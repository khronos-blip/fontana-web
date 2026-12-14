const { test, expect } = require("@playwright/test");

test.describe("Agregar Fontana a Inicio en iPhone", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("la guía se puede cerrar y solo recuerda la confirmación explícita", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: false });
    });
    await page.goto("/");
    const button = page.locator("#nav #installButton");
    const dialog = page.locator("dialog#installDialog");
    await expect(button).toHaveAccessibleName("Agregar a pantalla de inicio");
    await button.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Compartir");
    await expect(dialog).toContainText(/Agregar a Inicio/i);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await dialog.getByRole("button", { name: "Ya lo agregué" }).click();
    await expect(dialog).toBeHidden();
    await expect(button).toBeHidden();
    await page.reload();
    await expect(button).toBeHidden();
  });

  test("el botón ocupa una línea y conserva su zona táctil sin tapar WhatsApp ni el carrito", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: false });
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 356, 390, 430, 768]) {
      await page.setViewportSize({ width, height: 844 });
      const install = page.locator("#installButton");
      await expect(install).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(install).toHaveCSS("border-top-width", "0px");
      const layout = await install.evaluate(button => {
        const label = document.createRange();
        label.selectNodeContents(button);
        return {
          lines: label.getClientRects().length,
          height: button.getBoundingClientRect().height,
          clipped: button.scrollWidth > button.clientWidth
        };
      });
      expect(layout.lines).toBe(1);
      expect(layout.clipped).toBe(false);
      expect(layout.height).toBeGreaterThanOrEqual(44);
      const boxes = [];
      for (const id of ["installButton", "whatsappChatLink", "cartButton"]) {
        const control = page.locator(`#nav #${id}`);
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
        for (const other of boxes) {
          expect(box.x >= other.x + other.width || other.x >= box.x + box.width ||
            box.y >= other.y + other.height || other.y >= box.y + box.height).toBe(true);
        }
        boxes.push(box);
      }
    }
  });

  for (const mode of ["navigator.standalone", "display-mode"]) {
    test(`oculta la opción al abrir la aplicación con ${mode}`, async ({ page }) => {
      await page.addInitScript(mode => {
        Object.defineProperty(navigator, "standalone", { value: mode === "navigator.standalone" });
        const nativeMatch = window.matchMedia.bind(window);
        window.matchMedia = query => nativeMatch(mode === "display-mode" && /display-mode:\s*standalone/.test(query) ? "all" : query);
      }, mode);
      await page.goto("/");
      await expect(page.locator("#installButton")).toBeHidden();
    });
  }
});

async function offerInstallation(page, outcome) {
  await page.evaluate(outcome => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.userChoice = new Promise(resolve => {
      event.prompt = async () => {
        window.promptCount++;
        resolve({ outcome, platform: "web" });
      };
    });
    window.promptCount = 0;
    window.dispatchEvent(event);
  }, outcome);
  await expect(page.locator("#installButton")).toBeVisible();
  expect(await page.evaluate(() => window.promptCount)).toBe(0);
}

test.describe("Instalación en Android", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });

  test("solo abre la instalación al pulsar y permite reintentar tras cancelar", async ({ page }) => {
    await page.goto("/");
    for (const outcome of ["dismissed", "accepted"]) {
      await offerInstallation(page, outcome);
      await page.locator("#installButton").click();
      expect(await page.evaluate(() => window.promptCount)).toBe(1);
      if (outcome === "dismissed" && await page.locator("#installDialog").isVisible()) await page.keyboard.press("Escape");
    }
    await expect(page.locator("#installButton")).toBeHidden();
  });

  test("appinstalled oculta la opción incluso si se instaló desde el navegador", async ({ page }) => {
    await page.goto("/");
    await offerInstallation(page, "accepted");
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(page.locator("#installButton")).toBeHidden();
  });

  test("reconoce la tienda instalada sin confundirla con el panel administrativo", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "getInstalledRelatedApps", {
        value: async () => [{ platform: "webapp", url: window.installedApp || "/admin/manifest.webmanifest" }]
      });
    });
    await page.goto("/");
    await expect(page.locator("#installButton")).toBeVisible();
    await page.evaluate(() => {
      window.installedApp = "/manifest.webmanifest";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.locator("#installButton")).toBeHidden();
  });

  test("ofrece ayuda sin el aviso nativo y con almacenamiento bloqueado", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
      Object.defineProperty(navigator, "getInstalledRelatedApps", {
        value: async () => { throw new DOMException("Blocked", "SecurityError"); }
      });
    });
    await page.goto("/");
    await page.locator("#installButton").click();
    await expect(page.getByRole("dialog")).toContainText("Instalar y crear acceso directo");
    await page.getByRole("button", { name: "Ya lo agregué" }).click();
    await expect(page.locator("#installButton")).toBeHidden();
  });
});

test("un navegador de escritorio sin instalación nativa no muestra ayuda de iPhone", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: false }));
  await page.goto("/");
  await expect(page.locator("#installButton")).toBeHidden();
});
