import { test, expect, type Page } from '@playwright/test';

type Rgb = [number, number, number];

/** Read one pixel of the client's light canvas at a normalized (0..1) point. */
function pixelAt(client: Page, x: number, y: number): Promise<Rgb> {
  return client.evaluate(
    ([fx, fy]) => {
      const canvas = document.getElementById('screen') as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      const px = Math.round(fx * canvas.width);
      const py = Math.round(fy * canvas.height);
      const [r, g, b] = ctx.getImageData(px, py, 1, 1).data;
      return [r, g, b] as Rgb;
    },
    [x, y] as const,
  );
}

/**
 * The light is drawn over black with brightness as alpha, so pure red at
 * brightness a reads back as red ≈ 255·a. closeTo's −0.5 digits allows ±1 for
 * the canvas's alpha rounding (|Δ| < 10^0.5 / 2).
 */
function litRed(brightness: number) {
  return [expect.closeTo(255 * brightness, -0.5), 0, 0];
}

test('controller drives the client light through the server, and sees it rendered', async ({
  browser,
}) => {
  const { controllerUrl, clientUrl } = test.info().config.metadata as Record<string, string>;

  // Separate contexts: the controller and headset are different devices.
  const controller = await (await browser.newContext()).newPage();
  await controller.goto(controllerUrl);
  await controller.getByLabel('I have read and agree to the terms of use.').check();
  await controller.getByRole('button', { name: 'Start session' }).click();
  // The session plate shows the code people type on the client.
  const codeText = controller
    .getByRole('region', { name: 'Session' })
    .getByText(/^Session code [A-Z0-9]{6}$/);
  await expect(codeText).toBeVisible();
  const code = (await codeText.textContent())!.trim().slice(-6);

  const client = await (await browser.newContext()).newPage();
  await client.goto(`${clientUrl}/?code=${code}`);
  await expect(client.locator('#overlay')).toBeHidden();

  // The default state: a red light at 50% brightness, centered.
  await expect.poll(() => pixelAt(client, 0.5, 0.5)).toEqual(litRed(0.5));

  await controller.getByRole('slider', { name: 'Brightness percent' }).fill('20');
  await controller.getByRole('slider', { name: /^Horizontal position/ }).fill('15');

  // The light moved left and dimmed; where it was is black again.
  await expect.poll(() => pixelAt(client, 0.15, 0.5)).toEqual(litRed(0.2));
  expect(await pixelAt(client, 0.5, 0.5)).toEqual([0, 0, 0]);

  // The client's ack of the latest frame comes back as the rendered confirmation.
  await expect(controller.getByText('Rendered on client')).toBeVisible();
});
