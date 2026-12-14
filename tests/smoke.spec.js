const { test, expect } = require("@playwright/test");
const { existsSync, readFileSync } = require("node:fs");

const expectedBottegaProducts = [
  { id:"bottega-de-cecco-tortiglioni", brand:"De Cecco", image:"assets/bottega/de-cecco-tortiglioni-fontana.jpg", description:"Pasta tortiglioni hecha de maíz, arroz integral y papa.", ingredients:"Maíz, arroz integral y papa.", seals:["Sin gluten", "Sin lactosa"] },
  { id:"bottega-de-cecco-penne-rigate", brand:"De Cecco", image:"assets/bottega/de-cecco-penne-rigate-fontana.jpg", description:"Pasta penne rigate hecha de maíz, arroz integral y papa.", ingredients:"Maíz, arroz integral y papa.", seals:["Sin gluten", "Sin lactosa"] },
  { id:"bottega-de-cecco-linguine", brand:"De Cecco", image:"assets/bottega/de-cecco-linguine-fontana.jpg", description:"Pasta linguine hecha de maíz, arroz integral y papa.", ingredients:"Maíz, arroz integral y papa.", seals:["Sin gluten", "Sin lactosa"] },
  { id:"bottega-de-cecco-aceite-oliva-classico", brand:"De Cecco", image:"assets/bottega/de-cecco-aceite-oliva-classico-fontana.jpg", description:"Aceite de oliva extra virgen clásico.", ingredients:"Olivas.", seals:["Sin gluten", "Sin azúcar", "Sin lactosa"] },
  { id:"bottega-pecorino-romano-dop", brand:"", image:"assets/bottega/pecorino-romano-dop-fontana.jpg", description:"Queso Pecorino Romano con denominación de origen protegida.", ingredients:"Leche de oveja y sal.", seals:["Sin gluten", "Sin azúcar", "Sin lactosa"] },
  { id:"bottega-provolone-valpadana-piccante", brand:"", image:"assets/bottega/provolone-valpadana-piccante-fontana.jpg", description:"Queso Provolone Valpadana de sabor picante.", ingredients:"Leche y sal.", seals:["Sin gluten"] },
  { id:"bottega-apetina-tomates-secos", brand:"Apetina", image:"assets/bottega/apetina-tomates-secos-fontana.jpg", description:"Queso blanco en aceite con tomates secos.", ingredients:"Leche, sal, tomates secos y aceite.", seals:["Sin gluten", "Sin azúcar"] },
  { id:"bottega-apetina-feta-aceitunas-negras", brand:"Apetina", image:"assets/bottega/apetina-feta-aceitunas-negras-fontana.jpg", description:"Feta en aceite con aceitunas negras.", ingredients:"Leche, sal, aceitunas y aceite.", seals:["Sin gluten", "Sin azúcar"] },
  { id:"bottega-arla-lactofree-queso-fresco", brand:"Arla", image:"assets/bottega/arla-lactofree-queso-fresco-fontana.jpg", description:"Queso fresco elaborado con leche deslactosada.", ingredients:"Leche deslactosada.", seals:["Sin gluten", "Sin azúcar", "Sin lactosa"] },
  { id:"bottega-cirio-passata", brand:"Cirio", image:"assets/bottega/cirio-passata-fontana.jpg", description:"Tomate tamizado tipo passata.", ingredients:"Tomates.", seals:["Sin gluten", "Sin azúcar", "Sin lactosa"] },
  { id:"bottega-barilla-pesto-sin-ajo", brand:"Barilla", image:"assets/bottega/barilla-pesto-sin-ajo-fontana.jpg", description:"Pesto genovés sin ajo.", ingredients:"Albahaca, Grana Padano, aceite y sal.", seals:["Sin gluten", "Sin azúcar", "Sin lactosa"] }
];

const previewPages = new WeakSet();

async function openPreview(page) {
  if (!previewPages.has(page)) {
    await page.route(/\/config(?:\.[a-f0-9]+)?\.js(?:\?.*)?$/, async route => {
      const response = await route.fetch({ maxRetries: 2 });
      const body = (await response.text()).replace("previewMode: false", "previewMode: true");
      await route.fulfill({ response, body });
    });
    previewPages.add(page);
  }
  await page.goto("/");
}

async function stubNonessentialImages(page, preservePaths = []) {
  const preserved = new Set(preservePaths.map(path => String(path).replace(/^\/+/, "")));
  await page.route(/\.(?:avif|gif|jpe?g|png|webp)(?:\?.*)?$/i, route => {
    const pathname = new URL(route.request().url()).pathname.replace(/^\/+/, "");
    if (preserved.has(pathname)) return route.continue();
    return route.fulfill({
      status:200,
      contentType:"image/svg+xml",
      body:'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200"/>'
    });
  });
}

async function expectModalPageLocked(page, expectedScrollY) {
  await expect(page.locator("body")).toHaveClass(/product-modal-open/);
  await expect(page.locator("body")).not.toHaveCSS("position", "fixed");
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  if (Number.isFinite(expectedScrollY)) {
    const currentScrollY = await page.evaluate(() => scrollY);
    expect(Math.abs(currentScrollY - expectedScrollY)).toBeLessThanOrEqual(1);
  }
}

async function expectModalPageUnlocked(page) {
  await expect(page.locator("body")).not.toHaveClass(/product-modal-open/);
  await expect(page.locator("body")).not.toHaveCSS("position", "fixed");
  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
}

async function openFlavorChoice(page, builderSelector) {
  const flavorSelector = builderSelector.includes("fomb") ? ".fomb-flavors" : ".fonkie-flavors";
  const panel = page.locator(`${builderSelector} .choice-panel`).filter({ has: page.locator(flavorSelector) });
  if (!(await panel.getAttribute("open"))) await panel.locator("summary").click();
  await expect(panel).toHaveAttribute("open", "");
}

async function expectFlavorSelectorReadable(grid) {
  const rows = await grid.locator(".fonkie-flavor,.fomb-flavor").evaluateAll(elements => elements.map(element => {
    const name = element.querySelector(".fonkie-flavor-name");
    const stepper = element.querySelector(".fonkie-stepper");
    const rowBox = element.getBoundingClientRect();
    const nameBox = name.getBoundingClientRect();
    const stepperBox = stepper.getBoundingClientRect();
    const inside = box => box.left >= rowBox.left - 1 && box.right <= rowBox.right + 1
      && box.top >= rowBox.top - 1 && box.bottom <= rowBox.bottom + 1;
    return {
      fontSize: Number.parseFloat(getComputedStyle(name).fontSize),
      textWidth: nameBox.width,
      rowFits: element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1,
      childrenInside: inside(nameBox) && inside(stepperBox),
      nameBeforeStepper: nameBox.right <= stepperBox.left + 1,
      buttons: [...stepper.querySelectorAll("button")].map(button => {
        const box = button.getBoundingClientRect();
        return { width: box.width, height: box.height, inside: inside(box) };
      })
    };
  }));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.fontSize).toBeGreaterThanOrEqual(13);
    expect(row.textWidth).toBeGreaterThanOrEqual(100);
    expect(row.rowFits).toBe(true);
    expect(row.childrenInside).toBe(true);
    expect(row.nameBeforeStepper).toBe(true);
    expect(row.buttons).toHaveLength(2);
    for (const button of row.buttons) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.inside).toBe(true);
    }
  }
}

async function openProductCard(page, selector) {
  const card = typeof selector === "string" ? page.locator(selector) : selector;
  const expanded = page.locator(".product-expanded");
  const alreadyExpanded = await card.evaluate(element => element.classList.contains("product-expanded"));
  if (!alreadyExpanded && await expanded.count()) {
    await expanded.locator(".product-expanded-media").click();
    await expect(expanded).toHaveCount(0, { timeout: 1500 });
  }
  await expect(card).toHaveClass(/product-flip-ready/, { timeout: 10_000 });
  if (!(await card.evaluate(element => element.classList.contains("product-flipped")))) {
    await card.locator(".product-media").first().click();
  }
  await expect(card).toHaveClass(/product-flipped/);
  return card;
}

async function closeProductCard(page) {
  const expanded = page.locator(".product-expanded");
  if (!await expanded.count()) return;
  await expanded.locator(".product-expanded-media").click();
  await expect(expanded).toHaveCount(0, { timeout: 1500 });
}

async function expectCheckoutDatesContained(page, expectedIds) {
  const layout = await page.locator("#checkoutForm").evaluate((form, dateIds) => {
    const visible = element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    };
    const box = element => {
      const rect = element.getBoundingClientRect();
      return { left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom, width:rect.width, height:rect.height };
    };
    const visibleDates = [...form.querySelectorAll('input[type="date"]')].filter(visible);
    const dates = dateIds.map(id => {
      const input = form.querySelector(`#${id}`);
      const field = input.closest(".field");
      const card = input.closest(".split-delivery-card");
      return {
        id,
        input:box(input),
        field:box(field),
        card:card ? box(card) : null
      };
    });
    const drawer = form.closest("#drawer");
    const splitFields = form.querySelector("#splitDeliveryFields");
    const containers = dateIds.map(id => form.querySelector(`#${id}`).closest(".field"))
      .filter((element, index, list) => element && visible(element) && list.indexOf(element) === index)
      .map(element => ({
        name:element.id || element.className,
        clientWidth:element.clientWidth,
        scrollWidth:element.scrollWidth
      }));
    return {
      visibleIds:visibleDates.map(input => input.id),
      dates,
      containers,
      form:box(form),
      drawer:box(drawer),
      splitFields:visible(splitFields) ? box(splitFields) : null,
      pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    };
  }, expectedIds);

  expect(layout.visibleIds).toEqual(expectedIds);
  expect(layout.pageOverflow).toBeLessThanOrEqual(0);
  expect(layout.form.left).toBeGreaterThanOrEqual(layout.drawer.left - 1);
  expect(layout.form.right).toBeLessThanOrEqual(layout.drawer.right + 1);
  if (layout.splitFields) {
    expect(layout.splitFields.left).toBeGreaterThanOrEqual(layout.form.left - 1);
    expect(layout.splitFields.right).toBeLessThanOrEqual(layout.form.right + 1);
  }
  for (const date of layout.dates) {
    expect(date.input.width, date.id).toBeGreaterThan(0);
    expect(date.input.left, `${date.id} dentro del campo`).toBeGreaterThanOrEqual(date.field.left - 1);
    expect(date.input.right, `${date.id} dentro del campo`).toBeLessThanOrEqual(date.field.right + 1);
    if (date.card) {
      expect(date.input.left, `${date.id} dentro de la tarjeta`).toBeGreaterThanOrEqual(date.card.left - 1);
      expect(date.input.right, `${date.id} dentro de la tarjeta`).toBeLessThanOrEqual(date.card.right + 1);
    }
  }
  for (const container of layout.containers) {
    expect(container.scrollWidth, `${container.name} sin desborde interno`).toBeLessThanOrEqual(container.clientWidth + 1);
  }
}

async function seekPhysicalCardTurn(locator, currentTime = 430) {
  await expect.poll(() => locator.evaluate(element => element.getAnimations()
    .filter(animation => animation.effect?.target === element)
    .length)).toBeGreaterThan(0);
  await locator.evaluate((element, time) => {
    const animation = element.getAnimations()
      .find(candidate => candidate.effect?.target === element);
    animation.pause();
    animation.currentTime = time;
  }, currentTime);
}

async function resumePhysicalCardTurn(locator) {
  await locator.evaluate(element => {
    const animation = element.getAnimations()
      .find(candidate => candidate.effect?.target === element);
    animation?.play();
  });
}

async function swipeExpandedFlavor(page, direction, targetSelector = ".builder-flavor-expanded-media") {
  const target = page.locator(targetSelector);
  await expect(target).toBeVisible();
  await target.evaluate((element, swipeDirection) => {
    const box = element.getBoundingClientRect();
    const y = box.top + (box.height * .48);
    const startX = swipeDirection === "left" ? box.left + (box.width * .78) : box.left + (box.width * .22);
    const endX = swipeDirection === "left" ? box.left + (box.width * .22) : box.left + (box.width * .78);
    const eventOptions = (type, x, buttons) => ({
      pointerId: 41,
      pointerType: "touch",
      isPrimary: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons,
      bubbles: true,
      cancelable: true
    });
    element.dispatchEvent(new PointerEvent("pointerdown", eventOptions("pointerdown", startX, 1)));
    element.dispatchEvent(new PointerEvent("pointermove", eventOptions("pointermove", (startX + endX) / 2, 1)));
    element.dispatchEvent(new PointerEvent("pointerup", eventOptions("pointerup", endX, 0)));
  }, direction);
}

async function expectExpandedFlavorLayoutFits(overlay, { fixed = false, layout: expectedLayout = null } = {}) {
  const layout = await overlay.evaluate(element => {
    const box = element.getBoundingClientRect();
    const media = element.querySelector(".builder-flavor-expanded-media")?.getBoundingClientRect();
    const detailsElement = element.querySelector(".builder-flavor-expanded-details");
    const details = detailsElement?.getBoundingClientRect();
    const backElement = element.querySelector(".builder-flavor-flip-back");
    const back = backElement?.getBoundingClientRect();
    const cue = element.querySelector(".builder-flavor-swipe-cue")?.getBoundingClientRect();
    const dock = element.querySelector(".builder-flavor-swipe-dock")?.getBoundingClientRect();
    const actions = element.querySelector(".builder-flavor-expanded-actions")?.getBoundingClientRect();
    const quantityCopy = element.querySelector(".builder-flavor-quantity-copy")?.getBoundingClientRect();
    const quantity = element.querySelector(".builder-flavor-quantity")?.getBoundingClientRect();
    const quantityOutput = element.querySelector(".builder-flavor-quantity-output")?.getBoundingClientRect();
    const quantityButtons = [...element.querySelectorAll(".builder-flavor-quantity-button")]
      .map(control => control.getBoundingClientRect());
    const done = element.querySelector(".builder-flavor-done")?.getBoundingClientRect();
    const visibleControls = [...element.querySelectorAll('button,[role="slider"]')]
      .filter(control => control.getClientRects().length && !control.hidden)
      .map(control => control.getBoundingClientRect());
    const viewportLeft = window.visualViewport?.offsetLeft || 0;
    const viewportTop = window.visualViewport?.offsetTop || 0;
    const viewportRight = viewportLeft + (window.visualViewport?.width || window.innerWidth);
    const viewportBottom = viewportTop + (window.visualViewport?.height || window.innerHeight);
    const inside = (child, parent, tolerance = 1) => Boolean(child && parent
      && child.top >= parent.top - tolerance
      && child.bottom <= parent.bottom + tolerance
      && child.left >= parent.left - tolerance
      && child.right <= parent.right + tolerance);
    const intersection = (first, second) => {
      if (!first || !second) return 0;
      return Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left))
        * Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
    };
    const actionParts = [quantityCopy, quantity, done].filter(Boolean);
    const actionPartsDoNotOverlap = actionParts.every((part, index) => (
      actionParts.slice(index + 1).every(other => intersection(part, other) <= 1)
    ));
    const mediaDetailsHorizontalOverlap = media && details
      ? Math.max(0, Math.min(media.right, details.right) - Math.max(media.left, details.left))
      : 0;
    const mediaDetailsVerticalOverlap = media && details
      ? Math.max(0, Math.min(media.bottom, details.bottom) - Math.max(media.top, details.top))
      : 0;
    return {
      overlayInsideViewport: box.left >= viewportLeft - 1
        && box.right <= viewportRight + 1
        && box.top >= viewportTop - 1
        && box.bottom <= viewportBottom + 1,
      mainPanelsInsideOverlay: Boolean(back && media && details
        && inside(back, box)
        && inside(media, back)
        && inside(details, back)),
      internalPanelsDoNotScroll: [element, backElement, detailsElement]
        .filter(Boolean)
        .every(panel => panel.scrollHeight <= panel.clientHeight + 1
          && panel.scrollWidth <= panel.clientWidth + 1),
      panelMetrics: [element, backElement, detailsElement].filter(Boolean).map(panel => ({
        className: panel.className,
        clientWidth: panel.clientWidth,
        scrollWidth: panel.scrollWidth,
        clientHeight: panel.clientHeight,
        scrollHeight: panel.scrollHeight
      })),
      detailsHeight: details?.height || 0,
      detailsClientHeight: detailsElement?.clientHeight || 0,
      detailsScrollHeight: detailsElement?.scrollHeight || 0,
      detailsClientWidth: detailsElement?.clientWidth || 0,
      detailsScrollWidth: detailsElement?.scrollWidth || 0,
      detailsScrollTop: detailsElement?.scrollTop || 0,
      detailsScrollLeft: detailsElement?.scrollLeft || 0,
      detailsOverflowY: detailsElement ? getComputedStyle(detailsElement).overflowY : "",
      detailsChildrenInside: Boolean(details && detailsElement
        && [...detailsElement.children]
          .filter(child => child.getClientRects().length)
          .every(child => inside(child.getBoundingClientRect(), details))),
      layout: mediaDetailsHorizontalOverlap <= 1 && mediaDetailsVerticalOverlap > 1
        ? "lateral"
        : mediaDetailsVerticalOverlap <= 1 && mediaDetailsHorizontalOverlap > 1
          ? "stacked"
          : "overlapping",
      cueInsideMedia: Boolean(media && cue
        && inside(cue, media)),
      dockInsideMedia: Boolean(media && dock && inside(dock, media)),
      cueBeforeDetails: Boolean(cue && details && cue.bottom <= details.top + 1),
      dockBeforeDetails: Boolean(dock && details && dock.bottom <= details.top + 1),
      actionsInsideDetails: Boolean(actions && details && inside(actions, details)),
      actionPartsInside: Boolean(actions && details
        && actionParts.length === 3
        && actionParts.every(part => inside(part, actions) && inside(part, details))),
      actionPartsVisible: actionParts.length === 3
        && actionParts.every(part => part.width > 1 && part.height > 1),
      actionPartsDoNotOverlap,
      quantityOutputInside: Boolean(quantityOutput && quantity && inside(quantityOutput, quantity)),
      quantityButtonsInside: Boolean(quantity && quantityButtons.length === 2
        && quantityButtons.every(control => inside(control, quantity))),
      quantityButtonsAreTouchSized: quantityButtons.length === 2
        && quantityButtons.every(control => control.width >= 44 && control.height >= 44),
      allControlsInsideOverlay: visibleControls.length === 5
        && visibleControls.every(control => inside(control, box)),
      allControlsAreTouchSized: visibleControls.length === 5
        && visibleControls.every(control => control.width >= 44 && control.height >= 44),
      doneInsideOverlay: Boolean(done && inside(done, box)),
      pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth
    };
  });
  expect(layout.overlayInsideViewport).toBe(true);
  expect(layout.mainPanelsInsideOverlay).toBe(true);
  expect(layout.internalPanelsDoNotScroll, JSON.stringify(layout.panelMetrics)).toBe(true);
  expect(layout.detailsHeight).toBeGreaterThan(0);
  expect(layout.detailsScrollTop).toBeLessThanOrEqual(1);
  expect(layout.detailsScrollLeft).toBeLessThanOrEqual(1);
  expect(layout.detailsScrollHeight).toBeLessThanOrEqual(layout.detailsClientHeight + 1);
  expect(layout.detailsScrollWidth).toBeLessThanOrEqual(layout.detailsClientWidth + 1);
  if (fixed) expect(["hidden", "clip"]).toContain(layout.detailsOverflowY);
  if (expectedLayout) expect(layout.layout).toBe(expectedLayout);
  expect(layout.detailsChildrenInside).toBe(true);
  expect(layout.cueInsideMedia).toBe(true);
  expect(layout.dockInsideMedia).toBe(true);
  if (layout.layout === "stacked") {
    expect(layout.cueBeforeDetails).toBe(true);
    expect(layout.dockBeforeDetails).toBe(true);
  }
  expect(layout.actionsInsideDetails).toBe(true);
  expect(layout.actionPartsInside).toBe(true);
  expect(layout.actionPartsVisible).toBe(true);
  expect(layout.actionPartsDoNotOverlap).toBe(true);
  expect(layout.quantityOutputInside).toBe(true);
  expect(layout.quantityButtonsInside).toBe(true);
  expect(layout.quantityButtonsAreTouchSized).toBe(true);
  expect(layout.allControlsInsideOverlay).toBe(true);
  expect(layout.allControlsAreTouchSized).toBe(true);
  expect(layout.doneInsideOverlay).toBe(true);
  expect(layout.pageFits).toBe(true);
  return layout;
}

async function waitForExpandedFlavorLayout(overlay, expectedLayout) {
  await expect.poll(() => overlay.evaluate((element, expected) => {
    const box = element.getBoundingClientRect();
    const media = element.querySelector(".builder-flavor-expanded-media")?.getBoundingClientRect();
    const details = element.querySelector(".builder-flavor-expanded-details")?.getBoundingClientRect();
    if (!media || !details) return false;
    const horizontalOverlap = Math.max(
      0,
      Math.min(media.right, details.right) - Math.max(media.left, details.left)
    );
    const verticalOverlap = Math.max(
      0,
      Math.min(media.bottom, details.bottom) - Math.max(media.top, details.top)
    );
    const layout = horizontalOverlap <= 1 && verticalOverlap > 1
      ? "lateral"
      : verticalOverlap <= 1 && horizontalOverlap > 1
        ? "stacked"
        : "overlapping";
    const viewportLeft = window.visualViewport?.offsetLeft || 0;
    const viewportTop = window.visualViewport?.offsetTop || 0;
    const viewportRight = viewportLeft + (window.visualViewport?.width || window.innerWidth);
    const viewportBottom = viewportTop + (window.visualViewport?.height || window.innerHeight);
    return layout === expected
      && box.left >= viewportLeft - 1
      && box.right <= viewportRight + 1
      && box.top >= viewportTop - 1
      && box.bottom <= viewportBottom + 1;
  }, expectedLayout)).toBe(true);
}

async function fillCheckout(page, { allergies = false, birthdayCandle = false } = {}) {
  const expanded = page.locator(".product-expanded");
  if (await expanded.count()) {
    const closing = await expanded.evaluate(element => element.classList.contains("product-expanded-closing"));
    if (!closing) await expanded.locator(".product-expanded-media").click();
    await expect(expanded).toHaveCount(0, { timeout: 1500 });
  }
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  await page.locator("#customerName").fill("Andrea Pérez");
  await page.locator("#customerPhone").fill("0412 000 0000");
  const minimumDate = await page.locator("#requestedDate").getAttribute("min");
  await page.locator("#requestedDate").fill(minimumDate);
  await page.locator("#paymentMethod").selectOption({ label: "Pago Móvil" });
  if (await page.locator("#birthdayCandlePanel").isVisible()) {
    await page.locator(`input[name="birthdayCandle"][value="${birthdayCandle ? "yes" : "no"}"]`).check();
  }
  await page.locator(`input[name="hasAllergies"][value="${allergies ? "yes" : "no"}"]`).check();
  if (allergies) {
    await page.locator('input[name="allergens"][value="Frutos secos"]').check();
    await page.locator(".item-allergy-field").first().locator("summary").click();
    await page.locator('[name^="allergyNote:"]').first().fill("Evitar frutos secos");
    await page.locator("#crossContamination").check();
  }
}

function createBuilderAvailabilityState() {
  return {
    version: 2,
    operations: { verified: true, electricityEnabled: true },
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    products: [],
    builders: {
      fonkies: {
        visible: true,
        availabilityMode: "available",
        status: "available",
        allowPreorder: false,
        immediate: true,
        immediateBoxAvailable: true,
        requiresElectricity: false,
        minimumQuantity: 4,
        singlePrice: 15,
        mixedPrice: 17,
        extraPrice: 3.5,
        image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
        flavors: [
          {
            name: "Fonkie con stock real",
            availabilityMode: "available",
            inventoryKey: "fonkie-stock-real",
            ingredients: "Harina de almendra y chocolate vegano oscuro",
            image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
            status: "available",
            allowPreorder: false,
            immediate: true,
            stockTracked: true
          },
          {
            name: "Fonkie para encargo",
            availabilityMode: "preorder",
            inventoryKey: "fonkie-preorder",
            ingredients: "Harina de almendra y pistacho",
            image: "assets/fonkie-pistachio-white-chocolate-fontana-pro.jpg",
            status: "sold-out",
            allowPreorder: true,
            immediate: false,
            minimumBusinessDays: 2,
            stockTracked: true
          },
          {
            name: "Fonkie sin inventario cargado",
            availabilityMode: "available",
            inventoryKey: "fonkie-pending",
            ingredients: "Harina de almendra y canela",
            image: "assets/fonkie-cinnamon-roll-fontana-pro.jpg",
            status: "available",
            allowPreorder: false,
            immediate: true
          }
        ]
      },
      fomb: {
        visible: true,
        availabilityMode: "available",
        status: "available",
        allowPreorder: false,
        immediate: true,
        immediateBoxAvailable: true,
        minimumQuantity: 4,
        sizes: [{ quantity: 4, price: 15 }, { quantity: 12, price: 30 }],
        extraPrice: 3.5,
        image: "assets/fomb-pistachio-fontana-pro.jpg",
        flavors: [
          {
            name: "Fomb con cantidad cargada",
            availabilityMode: "available",
            inventoryKey: "fomb-stock-real",
            ingredients: "Pistacho y chocolate blanco vegano",
            image: "assets/fomb-pistachio-fontana-pro.jpg",
            status: "available",
            allowPreorder: false,
            immediate: true,
            stockTracked: true
          },
          {
            name: "Fomb para encargo",
            availabilityMode: "preorder",
            inventoryKey: "fomb-preorder",
            ingredients: "Avellana y chocolate oscuro vegano",
            image: "assets/fomb-ferrero-fontana-pro.jpg",
            status: "sold-out",
            allowPreorder: true,
            immediate: false,
            minimumBusinessDays: 2,
            stockTracked: true
          },
          {
            name: "Fomb sin inventario cargado",
            availabilityMode: "available",
            inventoryKey: "fomb-pending",
            ingredients: "Coco y chocolate blanco vegano",
            image: "assets/fomb-raffaello-fontana-pro.jpg",
            status: "available",
            allowPreorder: false,
            immediate: true
          }
        ]
      }
    }
  };
}

function createRaviolisCatalogState() {
  return {
    version: 2,
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    operations: { verified: true, electricityEnabled: true },
    products: [{
      id: "raviolis",
      category: "salado",
      name: "Raviolis",
      price: 15,
      image: "assets/ravioli-fontana-pro.jpg",
      description: "Raviolis congelados con relleno a elección.",
      ingredients: "Harina de arroz, harina de yuca, maicena, huevo, aceite de oliva y sal.",
      weight: "180 G / 300 G",
      availabilityMode: "available",
      status: "available",
      visible: true,
      sizeLabel: "Elige la presentación",
      sizes: [
        { name: "180 g", price: 15, status: "available" },
        { name: "300 g", price: 20, status: "available" }
      ],
      variantLabel: "Elige el relleno",
      variants: [
        { name: "Carne", status: "available" },
        { name: "Ricotta de cabra y espinaca", status: "available" }
      ]
    }],
    builders: {}
  };
}

async function installBuilderAvailabilityCatalog(page) {
  await page.addInitScript(state => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify(state));
  }, createBuilderAvailabilityState());
}

async function installGatedCatalogHydration(page, state, delay = 1200) {
  const validationRequests = [];
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({
    status: 200,
    contentType: "text/css",
    body: ""
  }));
  await page.route("https://api.fontanasingluten.com/v1/catalog", async route => {
    await new Promise(resolve => setTimeout(resolve, delay));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ state })
    });
  });
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
    }
    validationRequests.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ ok: true })
    });
  });
  return { validationRequests };
}

async function installDelayedBuilderStockApi(page, delay = 350, maximumQuantity = Infinity) {
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  const activity = { started: 0, completed: 0, requests: [] };
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", async route => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
      return;
    }
    activity.started += 1;
    const request = route.request().postDataJSON();
    activity.requests.push(request);
    await new Promise(resolve => setTimeout(resolve, delay));
    const demandByFlavor = new Map();
    for (const check of request.checks || []) {
      const key = `${String(check.kind || "")}\u0000${String(check.flavor || "")}`;
      demandByFlavor.set(key, Number(demandByFlavor.get(key) || 0) + Math.max(0, Number(check.quantity) || 0));
    }
    const available = [...demandByFlavor.values()].every(quantity => quantity <= maximumQuantity);
    await route.fulfill({
      status: available ? 200 : 409,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(available
        ? { ok: true }
        : { error: `Solo quedan ${maximumQuantity} unidades disponibles.` })
    });
    activity.completed += 1;
  });
  return activity;
}

async function installGatedProductStockApi(page, maximumQuantity = 2) {
  const product = {
    id: "ballerine",
    category: "cakes",
    name: "Torta Ballerine",
    price: 12,
    image: "assets/ballerine-fontana-pro.jpg",
    description: "Individual para 1–2 personas.",
    ingredients: "Harina de almendra, monkfruit y huevo.",
    weight: "180 G APROX.",
    status: "available",
    stockQuantity: maximumQuantity,
    visible: true
  };
  const state = {
    version: 2,
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    operations: { verified: true, electricityEnabled: true },
    products: [product],
    builders: {}
  };
  const requests = [];
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", async route => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
      return;
    }
    const payload = route.request().postDataJSON();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    requests.push({ payload, release });
    await gate;
    const totals = new Map();
    for (const check of payload.checks || []) {
      const key = [check.kind, check.productId || check.flavor, check.size || "", check.variant || ""].join(":");
      totals.set(key, Number(totals.get(key) || 0) + Number(check.quantity || 0));
    }
    const available = [...totals.values()].every(quantity => quantity <= maximumQuantity);
    await route.fulfill({
      status: available ? 200 : 409,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(available
        ? { ok: true }
        : { error: `Solo quedan ${maximumQuantity} unidades disponibles.` })
    });
  });
  return { product, requests };
}

async function installGatedBuilderCommitApi(page) {
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  const gates = [];
  let gateNextValidation = false;
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", async route => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
      return;
    }
    const payload = route.request().postDataJSON();
    if (gateNextValidation) {
      gateNextValidation = false;
      let release;
      const pending = new Promise(resolve => { release = resolve; });
      gates.push({ payload, release });
      await pending;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ ok: true })
    });
  });
  return {
    gates,
    gateNext() { gateNextValidation = true; }
  };
}

function createExpandedFlavorLayoutState() {
  const fonkieFlavors = [
    ["Chips de Chocolate Oscuro", "Harina de almendra, huevo, aceite de coco, chocolate vegano oscuro y monkfruit", "fonkie-dark-chocolate-chips-fontana-pro.jpg"],
    ["Chispa de Chocolate Blanco", "Ingredientes pendientes de confirmar con Fontana", "fonkie-white-chocolate-chips-fontana-pro.jpg"],
    ["Pistacho con Chocolate Blanco", "Harina de almendra, huevo, aceite de coco, chocolate vegano blanco, pistacho y monkfruit", "fonkie-pistachio-white-chocolate-fontana-pro.jpg"],
    ["Triple Chocolate Fudge", "Harina de almendra, huevo, aceite de coco, chocolate vegano oscuro, cacao y monkfruit", "fonkie-triple-chocolate-fudge-fontana-pro.jpg"],
    ["Nutella Fit", "Harina de almendra, huevo, aceite de coco, nutella artesanal de cacao y avellana, aceite de oliva, alulosa y monkfruit", "fonkie-nutella-fit-fontana-pro.jpg"],
    ["Almond Caramel", "Harina de almendra, huevo, aceite de coco, cacao, caramelo de almendra y monkfruit", "fonkie-almond-caramel-fontana-pro.jpg"],
    ["Cinnamon Roll", "Harina de almendra, huevo, aceite de coco, chocolate vegano blanco, monkfruit y canela", "fonkie-cinnamon-roll-fontana-pro.jpg"],
    ["Kinder Bueno", "Harina de almendra, huevo, aceite de coco, chocolate vegano blanco, monkfruit, avellana y cacao", "fonkie-kinder-bueno-fontana-pro.jpg"],
    ["Chips Ahoy Fit", "Harina de arroz, harina de yuca, ghee, crema de dátiles, monkfruit, chispas de chocolate vegano y huevo", "fonkie-chips-ahoy-fit-fontana-pro.jpg"]
  ].map(([name, ingredients, image]) => ({
    name,
    ingredients,
    image: `assets/${image}`,
    status: "available"
  }));
  const fombFlavors = [
    ["Pistacho", "Almendra, chocolate blanco vegano, monkfruit, pistacho y blueberry", "fomb-pistachio-fontana-pro.jpg"],
    ["Dubai", "Almendra, chocolate blanco y oscuro vegano, monkfruit, pistacho y crunch de arroz", "fomb-dubai-fontana-pro.jpg"],
    ["Ferrero", "Almendra, chocolate oscuro vegano, monkfruit y avellana", "fomb-ferrero-fontana-pro.jpg"],
    ["Raffaello", "Almendra, chocolate blanco vegano, monkfruit, coco y avellana", "fomb-raffaello-fontana-pro.jpg"]
  ].map(([name, ingredients, image]) => ({
    name,
    ingredients,
    image: `assets/${image}`,
    status: "available"
  }));
  return {
    version: 2,
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    products: [],
    builders: {
      fonkies: {
        visible: true,
        status: "available",
        requiresElectricity: false,
        minimumQuantity: 4,
        singlePrice: 15,
        mixedPrice: 17,
        extraPrice: 3.5,
        flavors: fonkieFlavors
      },
      fomb: {
        visible: true,
        status: "available",
        requiresElectricity: false,
        minimumQuantity: 4,
        sizes: [{ quantity: 4, price: 15 }, { quantity: 12, price: 30 }],
        extraPrice: 3.5,
        flavors: fombFlavors
      }
    }
  };
}

async function installExpandedFlavorLayoutCatalog(page) {
  await page.addInitScript(state => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify(state));
  }, createExpandedFlavorLayoutState());
}

test("cliente prepara un pedido completo para WhatsApp", async ({ page }) => {
  await openPreview(page);
  const cake = await openProductCard(page, '[data-id="pistacho"]');
  await cake.locator(".product-back .add").click();
  await expect(page.locator("#cartCount")).toHaveText("1");
  await fillCheckout(page);
  await page.locator('#checkoutForm button[type="submit"]').click();

  const message = await page.evaluate(() => window.__copiedOrder);
  expect(message).toMatch(/^Hola Fontana sin gluten 💜 Quiero hacer este pedido:\n\n\*Pedido FNT-[^\n]+\*\n\n• 1× Torta de Pistacho y Frambuesa/);
  expect(message).toContain("\n\n*Total estimado: REF 59,00*\n\n");
  expect(message).toContain("• Nombre: Andrea Pérez");
  expect(message).toContain("• Teléfono: 0412 000 0000");
  expect(message).toContain("• Modalidad: Pickup en Mañongo (detalles por WhatsApp)");
  expect(message).toContain("• Fecha deseada para Pickup en Mañongo (detalles por WhatsApp):");
  expect(message).toContain("• Forma de pago: Pago Móvil");
  expect(message).toContain("• Condición de pago: 100% por adelantado; los datos se envían por WhatsApp");
  expect(message).toContain("• Vela de cumpleaños: No");
  expect(message).toContain("• Condiciones, alergias o intolerancias: No indica");
  expect(message).toContain("• Estado: pendiente de confirmación\nEnviaré el comprobante por este chat.");
  expect(message).toMatch(/\*El pedido se confirma únicamente cuando Fontana valide disponibilidad, pago y, si aplica, las condiciones, alergias o intolerancias indicadas\.\*$/);
});

test("checkout ofrece vela de cumpleaños solo cuando el pedido incluye una torta", async ({ page }) => {
  await openPreview(page);
  const cake = await openProductCard(page, '[data-id="pistacho"]');
  await cake.locator(".product-back .add").click();
  await fillCheckout(page, { birthdayCandle: true });
  await expect(page.locator("#birthdayCandlePanel")).toBeVisible();
  await expect(page.locator('input[name="birthdayCandle"]')).toHaveCount(2);
  await page.locator('#checkoutForm button[type="submit"]').click();
  expect(await page.evaluate(() => window.__copiedOrder)).toContain("• Vela de cumpleaños: Sí");

  await page.reload();
  await page.evaluate(() => localStorage.removeItem("fontana-cart-v1"));
  await page.reload();
  await page.getByRole("button", { name: "Bebida" }).click();
  const drink = await openProductCard(page, '[data-product-id="agua-minalba-600"]');
  await drink.locator(".product-back .add").click();
  await fillCheckout(page);
  await expect(page.locator("#birthdayCandlePanel")).toBeHidden();
  await page.locator('#checkoutForm button[type="submit"]').click();
  expect(await page.evaluate(() => window.__copiedOrder)).not.toContain("Vela de cumpleaños");
});

test("el menú acumula clics rápidos, respeta el stock y permite restar desde la tarjeta", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version: 2,
      settings: { productionWithElectricity: true, stockTodayOpen: true },
      products: [{
        id: "ballerine",
        category: "cakes",
        name: "Torta Ballerine",
        price: 12,
        image: "assets/ballerine-fontana-pro.jpg",
        description: "Individual para 1–2 personas.",
        ingredients: "Harina de almendra, monkfruit y huevo.",
        weight: "180 G APROX.",
        status: "available",
        stockQuantity: 3,
        visible: true
      }],
      builders: {}
    }));
  });
  await openPreview(page);
  const card = page.locator('[data-product-id="ballerine"]');
  const plus = card.locator(".product-front .add");
  const minus = card.locator(".product-front .product-minus");
  const quantity = card.locator(".product-front .product-menu-qty");

  await expect(minus).toBeHidden();
  await plus.evaluate(button => {
    for (let index = 0; index < 5; index += 1) button.click();
  });
  await expect(page.locator("#cartCount")).toHaveText("3");
  await expect(quantity).toHaveText("3");
  await expect(minus).toBeVisible();
  await expect(page.locator("#toast")).toContainText("Llegaste al máximo disponible de Torta Ballerine");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("controles-rapidos-producto-movil.png"), fullPage: false });

  await minus.click();
  await expect(quantity).toHaveText("2");
  await minus.click();
  await minus.click();
  await expect(page.locator("#cartCount")).toHaveText("0");
  await expect(minus).toBeHidden();
  await expect(quantity).toBeHidden();

  await page.setViewportSize({ width: 1366, height: 900 });
  const desktopCard = page.locator('[data-product-id="ballerine"]');
  await desktopCard.locator(".product-front .add").evaluate(button => {
    button.click();
    button.click();
  });
  await expect(desktopCard.locator(".product-front .product-menu-qty")).toHaveText("2");
  await expect(desktopCard.locator(".product-front .product-minus")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await desktopCard.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("controles-rapidos-producto-escritorio.png"), fullPage: false });
});

test("menú, carrito y checkout comparten una sola cola de stock para el mismo producto", async ({ page }) => {
  const { product, requests } = await installGatedProductStockApi(page, 2);
  await page.addInitScript(({ product }) => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id: `catalog-${product.id}`,
      productId: product.id,
      category: product.category,
      name: product.name,
      price: product.price,
      image: product.image,
      ingredients: product.ingredients,
      inventory: { kind: "product", productId: product.id, size: "", variant: "", preorder: false },
      qty: 1
    }]));
  }, { product });
  await page.goto("http://fontana.localhost:8767/");

  const card = page.locator('[data-product-id="ballerine"]');
  const menuPlus = card.locator(".product-front .add");
  await menuPlus.click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].payload.checks).toContainEqual(expect.objectContaining({
    kind: "product",
    productId: "ballerine",
    quantity: 2
  }));
  await expect(page.locator("#cartCount")).toHaveText("2");
  await expect(card.locator(".product-front .product-menu-qty")).toHaveText("2");

  await page.locator("#cartButton").click();
  const item = page.locator(".cart-item").filter({ hasText: product.name });
  await expect(item.locator(".qty b")).toHaveText("2");
  await item.getByRole("button", { name: "Sumar" }).click();
  await expect(item.locator(".qty b")).toHaveText("3", { timeout: 180 });
  await expect(page.locator("#cartCount")).toHaveText("3");
  await expect(card.locator(".product-front .product-menu-qty")).toHaveText("3");

  requests[0].release();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].payload.checks).toContainEqual(expect.objectContaining({
    kind: "product",
    productId: "ballerine",
    quantity: 3
  }));
  requests[1].release();
  await expect(item.locator(".qty b")).toHaveText("2", { timeout: 3_000 });
  await expect(page.locator("#cartCount")).toHaveText("2");
  await expect(card.locator(".product-front .product-menu-qty")).toHaveText("2");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1"))[0].qty)).toBe(2);

  await page.locator("#closeCart").click();
  await menuPlus.click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2].payload.checks).toContainEqual(expect.objectContaining({
    kind: "product",
    productId: "ballerine",
    quantity: 3
  }));
  await expect(card.locator(".product-front .product-menu-qty")).toHaveText("3");
  await page.locator("#cartButton").click();
  await expect(item.locator(".qty b")).toHaveText("3");
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeHidden();
  expect(requests).toHaveLength(3);

  requests[2].release();
  await expect.poll(() => requests.length).toBe(4);
  expect(requests[3].payload.checks).toContainEqual(expect.objectContaining({
    kind: "product",
    productId: "ballerine",
    quantity: 2
  }));
  await expect(page.locator("#checkoutForm")).toBeHidden();
  requests[3].release();
  await expect(page.locator("#checkoutForm")).toBeVisible({ timeout: 3_000 });
  await expect(page.locator("#cartCount")).toHaveText("2");
  await expect(card.locator(".product-front .product-menu-qty")).toHaveText("2");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1"))[0].qty)).toBe(2);
});

test("la ráfaga compacta de Fonkies y Fomb se refleja antes de validar y conserva los tramos", async ({ page }) => {
  const activity = await installDelayedBuilderStockApi(page);
  await page.goto("http://fontana.localhost:8767/");

  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const fonkieRow = page.locator('.fonkie-flavor[data-flavor="Fonkie con stock real"]');
  await fonkieRow.locator('[data-delta="1"]').evaluate(button => {
    for (let index = 0; index < 6; index += 1) button.click();
  });
  await expect(fonkieRow.locator("output")).toHaveText("6", { timeout: 180 });
  await expect(page.locator("#fonkieTotal")).toContainText("REF 22,00");
  await expect.poll(() => activity.started).toBeGreaterThan(0);
  expect(activity.completed).toBe(0);
  await expect.poll(() => activity.completed).toBeGreaterThan(0);
  await expect(fonkieRow.locator("output")).toHaveText("6");
  await fonkieRow.locator('[data-delta="-1"]').evaluate(button => {
    button.click();
    button.click();
  });
  await expect(fonkieRow.locator("output")).toHaveText("4", { timeout: 180 });
  await expect(page.locator("#fonkieTotal")).toContainText("REF 15,00");

  const completedBeforeFomb = activity.completed;
  const startedBeforeFomb = activity.started;
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await openFlavorChoice(page, ".fomb-builder");
  const fombRow = page.locator('.fomb-flavor[data-flavor="Fomb con cantidad cargada"]');
  const fombPlus = fombRow.locator('[data-delta="1"]');
  await fombPlus.evaluate(button => {
    for (let index = 0; index < 12; index += 1) button.click();
  });
  await expect(fombRow.locator("output")).toHaveText("12", { timeout: 180 });
  await expect(page.locator("#fombTotal")).toContainText("REF 30,00");
  await expect(page.locator('input[name="fombSize"][value="12"]')).toBeChecked();
  await expect.poll(() => activity.started).toBeGreaterThan(startedBeforeFomb);
  expect(activity.completed).toBe(completedBeforeFomb);
  await expect.poll(() => activity.completed).toBeGreaterThan(completedBeforeFomb);

  const completedAtTwelve = activity.completed;
  const startedAtTwelve = activity.started;
  await fombPlus.evaluate(button => button.click());
  await expect(fombRow.locator("output")).toHaveText("13", { timeout: 180 });
  await expect(page.locator("#fombTotal")).toContainText("REF 33,50");
  await expect(page.locator("#fombRule")).toContainText("12 + 1 bombón extra");
  await expect.poll(() => activity.started).toBeGreaterThan(startedAtTwelve);
  expect(activity.completed).toBe(completedAtTwelve);
  await expect.poll(() => activity.completed).toBeGreaterThan(completedAtTwelve);
  await expect(fombRow.locator("output")).toHaveText("13");
  await fombRow.locator('[data-delta="-1"]').evaluate(button => {
    button.click();
    button.click();
  });
  await expect(fombRow.locator("output")).toHaveText("11", { timeout: 180 });
  await expect(page.locator("#fombTotal")).toContainText("REF 39,50");
  await expect(page.locator('input[name="fombSize"][value="4"]')).toBeChecked();
});

test("un sabor retirado del carrito no bloquea una caja nueva de Fonkies en escritorio", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.flavors = [{
    ...state.builders.fonkies.flavors[0],
    name: "Chips Ahoy Fit",
    inventoryKey: "fonkie-chips-ahoy-fit",
    stockQuantity: 8
  }];
  const staleInventoryKey = "fonkie-sabor-retirado";
  const validationRequests = [];
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  await page.addInitScript(({ staleKey }) => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id: "fonkie-box-sabor-retirado",
      productId: "fonkie-box",
      name: "Caja de 4 Fonkies · Sabor retirado",
      price: 15,
      image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
      choices: "4 Sabor retirado · ENTREGA INMEDIATA",
      inventory: {
        kind: "fonkies",
        flavors: [{
          name: "Sabor retirado",
          inventoryKey: staleKey,
          qty: 4,
          preorder: false,
          stockState: "immediate"
        }],
        preorder: false,
        availability: "immediate"
      },
      qty: 1
    }]));
  }, { staleKey: staleInventoryKey });
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", async route => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
      return;
    }
    const payload = route.request().postDataJSON();
    validationRequests.push(payload);
    await new Promise(resolve => setTimeout(resolve, 275));
    const includesRemovedFlavor = (payload.checks || []).some(check => check.inventoryKey === staleInventoryKey);
    await route.fulfill({
      status: includesRemovedFlavor ? 409 : 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(includesRemovedFlavor
        ? { error: "No pudimos comprobar esta selección.", code: "invalid_option" }
        : { ok: true })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  await expect.poll(() => page.evaluate(key => {
    const item = JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
      .find(candidate => candidate.inventory?.flavors?.some(flavor => flavor.inventoryKey === key));
    return item?.inventory?.availability;
  }, staleInventoryKey)).toBe("unavailable");

  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const validRow = page.locator('.fonkie-flavor[data-inventory-key="fonkie-chips-ahoy-fit"]');
  const plus = validRow.locator('[data-delta="1"]');
  await plus.evaluate(button => {
    for (let index = 0; index < 4; index += 1) button.click();
  });
  await expect(validRow.locator("output")).toHaveText("4", { timeout: 180 });
  await expect(page.locator(".fonkie-builder")).toHaveAttribute("data-quantity-pending", "false", { timeout: 3_000 });
  await expect(page.locator("#addFonkieBox")).toBeEnabled();
  await page.locator("#addFonkieBox").click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .filter(item => item.inventory?.kind === "fonkies")
    .map(item => item.inventory.flavors?.[0]?.inventoryKey)
    .filter(Boolean)
    .includes(key), "fonkie-chips-ahoy-fit")).toBe(true);

  expect(validationRequests.length).toBeGreaterThanOrEqual(2);
  expect(validationRequests.flatMap(payload => payload.checks || []).some(check => (
    check.inventoryKey === "fonkie-chips-ahoy-fit" && Number(check.quantity) === 4
  ))).toBe(true);
  expect(validationRequests.flatMap(payload => payload.checks || []).some(check => (
    check.inventoryKey === staleInventoryKey
  ))).toBe(false);

  await page.locator("#cartButton").click();
  const staleItem = page.locator(".cart-item").filter({ hasText: "Sabor retirado" });
  await expect(staleItem).toBeVisible();
  await expect(staleItem.locator(".cart-choices")).toContainText("TEMPORALMENTE NO DISPONIBLE");
  await expect(page.locator("#continueCheckout")).toBeDisabled();
  await expect(page.locator("#checkoutForm")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(browserErrors).toEqual([]);
});

test("el fallback de Fomb suma el carrito con clave y la selección sin clave al validar", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const inventoryKey = "fomb-pistacho";
  const validationRequests = [];
  await page.addInitScript(({ stableKey }) => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id: "fomb-box-pistacho-persistido",
      productId: "fomb-box",
      category: "fomb",
      name: "Caja de 4 Fomb · Un sabor",
      price: 15,
      image: "assets/fomb-pistachio-fontana-pro.jpg",
      choices: "4 Pistacho · ENTREGA INMEDIATA",
      inventory: {
        kind: "fomb",
        flavors: [{
          name: "Pistacho",
          inventoryKey: stableKey,
          qty: 4,
          preorder: false,
          stockState: "immediate"
        }],
        boxSize: 4,
        extraCount: 0,
        preorder: false,
        availability: "immediate"
      },
      qty: 1
    }]));
  }, { stableKey: inventoryKey });
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 503,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ error: "Catálogo temporalmente no disponible" })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
    }
    validationRequests.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ ok: true })
    });
  });

  const pistachioDemand = payload => (payload?.checks || [])
    .filter(check => check.kind === "fomb" && (
      check.inventoryKey === inventoryKey || check.flavor === "Pistacho"
    ))
    .reduce((sum, check) => sum + Number(check.quantity || 0), 0);

  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator(".product").first()).toHaveClass(/product-flip-ready/);
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await openFlavorChoice(page, ".fomb-builder");
  const row = page.locator('.fomb-flavor[data-flavor="Pistacho"]');
  await expect(row).not.toHaveAttribute("data-inventory-key", /.+/);
  await row.locator('[data-delta="1"]').evaluate(button => {
    for (let index = 0; index < 4; index += 1) button.click();
  });
  await expect(row.locator("output")).toHaveText("4", { timeout: 180 });
  await expect(page.locator(".fomb-builder")).toHaveAttribute("data-quantity-pending", "false", { timeout: 3_000 });
  await expect.poll(() => validationRequests.length).toBe(1);
  expect(pistachioDemand(validationRequests[0])).toBe(8);

  await expect(page.locator("#addFombBox")).toBeEnabled();
  await page.locator("#addFombBox").click();
  await expect.poll(() => validationRequests.length).toBe(2);
  expect(pistachioDemand(validationRequests[1])).toBe(8);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .filter(item => item.inventory?.kind === "fomb")
    .reduce((total, item) => total + Number(item.qty || 0) * (item.inventory.flavors || [])
      .filter(flavor => flavor.name === "Pistacho")
      .reduce((sum, flavor) => sum + Number(flavor.qty ?? flavor.quantity ?? 0), 0), 0))).toBe(8);
});

test("cuatro clics tempranos de Fonkies se reproducen después de hidratar el catálogo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.flavors = [{
    ...state.builders.fonkies.flavors[0],
    name: "Chips de Chocolate Oscuro",
    inventoryKey: "fonkie-chips-oscuro",
    stockQuantity: 8
  }];
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  const { validationRequests } = await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const panel = document.querySelector(".fonkie-builder .choice-panel");
      const row = document.querySelector('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"]');
      if (panel) panel.open = true;
      const plus = row?.querySelector('[data-delta="1"]');
      for (let index = 0; index < 4; index += 1) plus?.click();
      window.__earlyFonkieBurst = {
        panelFound:Boolean(panel),
        rowFound:Boolean(row),
        quantityBeforeHydration:row?.querySelector("output")?.textContent || "",
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");
  await expect.poll(() => page.evaluate(() => window.__earlyFonkieBurst)).toEqual({
    panelFound:true,
    rowFound:true,
    quantityBeforeHydration:"0",
    captured:true
  });
  const hydratedRow = page.locator('.fonkie-flavor[data-inventory-key="fonkie-chips-oscuro"]');
  await expect(hydratedRow.locator("output")).toHaveText("4", { timeout: 3_000 });
  await expect(page.locator(".fonkie-builder")).toHaveAttribute("data-quantity-pending", "false", { timeout: 3_000 });
  expect(validationRequests.flatMap(payload => payload.checks || [])).toContainEqual(expect.objectContaining({
    kind: "fonkies",
    inventoryKey: "fonkie-chips-oscuro",
    quantity: 4
  }));
  await expect(page.locator("#toast")).not.toContainText(/No pudimos|Inténtalo|error/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(browserErrors).toEqual([]);
});

test("el menú queda interactivo al recibir el catálogo lento dentro del nuevo margen inicial", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.route("https://api.fontanasingluten.com/v1/catalog", async route => {
    await new Promise(resolve => setTimeout(resolve, 3_500));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ state: createBuilderAvailabilityState() })
    }).catch(() => {});
  });
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ ok: true })
  }));

  const startedAt = Date.now();
  await page.goto("http://fontana.localhost:8767/");
  const product = page.locator(".product").first();
  await expect(product).toHaveClass(/product-flip-ready/, { timeout: 5_200 });
  expect(Date.now() - startedAt).toBeLessThan(5_400);
  await expect(page.locator("#catalogVerification")).toBeHidden();

  await product.locator(".product-media").click();
  await expect(product).toHaveClass(/product-flipped/);
  await expect(page.locator(".product-flip-backdrop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(product).not.toHaveClass(/product-flipped/, { timeout: 1_500 });
  await expectModalPageUnlocked(page);

  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const builder = page.locator(".fonkie-builder");
  await expect(builder).toBeVisible();
  await expect(builder).toHaveAttribute("data-temporarily-unavailable", "false");
  await expect(page.locator("#electricityNotice")).toBeHidden();
  await openFlavorChoice(page, ".fonkie-builder");
  const row = page.locator(".fonkie-flavor").first();
  await expect(row.locator('[data-delta="1"]')).toBeEnabled();
  await row.locator('[data-delta="1"]').click();
  await expect(row.locator("output")).toHaveText("1", { timeout: 3_000 });
});

test("un producto renombrado durante la carga conserva el clic por su ID", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    version: 2,
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    operations: { verified: true, electricityEnabled: true },
    products: [{
      id: "agua-minalba-600",
      category: "beverages",
      name: "Agua Minalba",
      price: 2.5,
      image: "assets/beverage-minalba-600-fontana-pro.jpg",
      description: "Agua mineral refrigerada.",
      ingredients: "Agua mineral.",
      weight: "355 ML",
      availabilityMode: "available",
      status: "available",
      visible: true,
      stockQuantity: 8,
      stockTracked: true,
      immediate: true
    }],
    builders: {}
  };
  await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const card = document.querySelector('.product[data-product-id="agua-minalba-600"]');
      card?.querySelector(".product-media")?.click();
      window.__earlyRenamedProduct = {
        found:Boolean(card),
        originalName:card?.dataset.name || "",
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");
  await expect.poll(() => page.evaluate(() => window.__earlyRenamedProduct)).toEqual({
    found:true,
    originalName:"Agua mineral Minalba 355 ml",
    captured:true
  });
  const card = page.locator('.product[data-product-id="agua-minalba-600"]');
  await expect(card).toHaveAttribute("data-name", "Agua Minalba");
  await expect(card).toHaveClass(/product-flipped/, { timeout: 4_000 });
  await expect(card.locator(".product-back .product-top h3")).toHaveText("Agua Minalba");
  await expect(page.locator(".product-flip-backdrop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expectModalPageUnlocked(page);
});

test("un clic temprano en una torta estática renombrada conserva el preorden", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = {
    version: 2,
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    operations: { verified: true, electricityEnabled: true },
    products: [{
      id: "pistacho",
      category: "cakes",
      name: "Torta de Pistacho & Frambuesa",
      price: 59,
      image: "assets/pistachio-raspberry-fontana-v2.jpg",
      description: "Torta de pistacho y frambuesa.",
      ingredients: "Harina de almendra, pistacho y frambuesa.",
      weight: "1 KG",
      availabilityMode: "preorder",
      status: "sold-out",
      allowPreorder: true,
      immediate: false,
      minimumBusinessDays: 2,
      visible: true
    }],
    builders: {}
  };
  await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const card = document.querySelector('.product[data-id="pistacho"]');
      // Simula el HTML antiguo que solo tenía data-id y un nombre distinto.
      card?.removeAttribute("data-product-id");
      card?.querySelector(".add")?.click();
      window.__earlyCakePreorder = {
        found:Boolean(card),
        originalName:card?.dataset.name || "",
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");
  await expect.poll(() => page.evaluate(() => window.__earlyCakePreorder)).toEqual({
    found:true,
    originalName:"Torta de Pistacho y Frambuesa",
    captured:true
  });
  await expect.poll(() => page.evaluate(() => {
    const item = JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")[0];
    return item && {
      id:item.id,
      productId:item.inventory?.productId,
      name:item.name,
      price:item.price,
      preorder:item.inventory?.preorder,
      days:item.inventory?.minimumBusinessDays,
      qty:item.qty
    };
  }), { timeout: 4_000 }).toEqual({
    id:"catalog-pistacho",
    productId:"pistacho",
    name:"Torta de Pistacho & Frambuesa",
    price:59,
    preorder:true,
    days:2,
    qty:1
  });
  await expect(page.locator("#cartCount")).toHaveText("1");
  await expect(page.locator("#toast")).not.toContainText("Ese producto cambió");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("la copia rápida mantiene tortas en preorden si falla la primera carga del catálogo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const validationRequests = [];
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 503,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ error:"catalog unavailable" })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", async route => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST,OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
    }
    validationRequests.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ ok:true })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  const cake = page.locator('.product[data-product-id="pistacho"]');
  await expect(cake).toContainText("PREORDENAR · 2 DÍAS");
  await expect(cake.locator(".price").first()).toHaveText("REF 59,00");
  await expect(cake.locator(".add")).toHaveText("PREORDENAR");
  await cake.locator(".add").click();
  await expect(page.locator("#cartCount")).toHaveText("1");
  await expect.poll(() => validationRequests.length).toBeGreaterThan(0);
  expect(validationRequests[0].checks).toContainEqual(expect.objectContaining({
    kind:"product",
    productId:"pistacho",
    preorder:true,
    quantity:1
  }));

  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-choices")).toContainText("PRE-ORDER · 2 días");
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeVisible();
  expect(validationRequests.flatMap(payload => payload.checks || [])).toContainEqual(expect.objectContaining({
    kind:"product",
    productId:"pistacho",
    preorder:true,
    quantity:1
  }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("la vista local valida una torta agotada que la dueña permite preordenar", async ({ page }) => {
  const product = {
    id:"torta-preorden-local",
    category:"cakes",
    name:"Torta de preorden local",
    price:40,
    image:"assets/chocolate-fontana-v2.jpg",
    description:"Torta completa.",
    ingredients:"Harina de almendra.",
    weight:"1 KG",
    availabilityMode:"preorder",
    status:"sold-out",
    stockQuantity:0,
    allowPreorder:true,
    immediate:false,
    minimumBusinessDays:2,
    visible:true
  };
  await page.addInitScript(catalogProduct => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version:2,
      settings:{productionWithElectricity:true,stockTodayOpen:true},
      operations:{verified:true,electricityEnabled:true},
      products:[catalogProduct],
      builders:{}
    }));
  }, product);

  await openPreview(page);
  const cake = page.locator('[data-product-id="torta-preorden-local"]');
  await expect(cake.locator(".add")).toHaveText("PREORDENAR");
  await cake.locator(".add").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-choices")).toContainText("PRE-ORDER · 2 días");
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeVisible();
  await expect(page.locator("#drawerStatus")).not.toContainText("suficientes unidades");
});

test("el primer clic no añade un preorden obsoleto que la dueña ya desactivó", async ({ page }) => {
  let validations = 0;
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status:503,
    contentType:"application/json",
    headers:{"access-control-allow-origin":"*"},
    body:JSON.stringify({error:"catalog unavailable"})
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({
      status:204,
      headers:{
        "access-control-allow-origin":"*",
        "access-control-allow-methods":"POST,OPTIONS",
        "access-control-allow-headers":"content-type"
      }
    });
    validations += 1;
    return route.fulfill({
      status:409,
      contentType:"application/json",
      headers:{"access-control-allow-origin":"*"},
      body:JSON.stringify({error:"Este producto ya no está disponible.",code:"unavailable_product"})
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  await page.locator('[data-product-id="pistacho"] .add').click();
  await expect.poll(() => validations).toBe(1);
  await expect(page.locator("#cartCount")).toHaveText("0");
  await expect(page.locator("#toast")).toContainText("ya no está disponible");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]"))).toEqual([]);
});

test("una galería estática abierta durante la carga conserva el sabor sin data-flavor", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  let releaseWarmImage;
  const warmImageGate = new Promise(resolve => { releaseWarmImage = resolve; });
  await page.route("**/assets/fonkie-dark-chocolate-chips-fontana-pro.jpg", async route => {
    await warmImageGate;
    await route.continue();
  });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.flavors = [{
    ...state.builders.fonkies.flavors[0],
    name: "Chips de Chocolate Oscuro",
    inventoryKey: "fonkie-chips-oscuro",
    stockQuantity: 8
  }];
  await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const filter = document.querySelector('.filter[data-filter="fonkies"]');
      const card = document.querySelector(".fonkie-gallery-card");
      const label = card?.querySelector("span")?.textContent.trim() || "";
      const hadFlavorAttribute = card?.hasAttribute("data-flavor") === true;
      filter?.click();
      card?.click();
      window.__earlyStaticGallery = {
        filterFound:Boolean(filter),
        cardFound:Boolean(card),
        label,
        hadFlavorAttribute,
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");

  try {
    await expect.poll(() => page.evaluate(() => window.__earlyStaticGallery)).toEqual({
      filterFound:true,
      cardFound:true,
      label:"Chips de Chocolate Oscuro",
      hadFlavorAttribute:false,
      captured:true
    });
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible({ timeout: 4_000 });
    await expect(overlay).toHaveAttribute("aria-label", /^Fonkie Chips de Chocolate Oscuro(?:\.|$)/);
    await expect(overlay.locator(".builder-flavor-expanded-details h3")).toHaveText("Chips de Chocolate Oscuro");
    await expect(page.locator(".product-expanded")).toHaveCount(0);
  } finally {
    releaseWarmImage();
  }
  await expect(page.locator('.filter[data-filter="fonkies"]')).not.toHaveAttribute("aria-busy", /.+/);
});

test("un sabor abierto durante la hidratación conserva el scroll profundo al cerrarse", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.flavors = [{
    ...state.builders.fonkies.flavors[0],
    name: "Chips de Chocolate Oscuro",
    inventoryKey: "fonkie-chips-oscuro",
    stockQuantity: 8
  }];
  await installGatedCatalogHydration(page, state, 1800);

  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator("#products .product")).toHaveCount(34);
  await expect(page.locator(".fonkie-builder .fonkie-gallery-card").first()).toBeVisible();
  const before = await page.evaluate(() => {
    const builder = document.querySelector(".fonkie-builder");
    const initialRect = builder.getBoundingClientRect();
    window.scrollTo({
      top:window.scrollY + initialRect.top - ((window.innerHeight - initialRect.height) / 2),
      behavior:"instant"
    });
    const top = builder.getBoundingClientRect().top;
    builder.querySelector(".fonkie-gallery-card")?.click();
    return {
      y:scrollY,
      top,
      captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
    };
  });
  expect(before.y).toBeGreaterThan(1000);
  expect(before.captured).toBe(true);

  const overlay = page.locator(".builder-flavor-flip-card");
  await expect(overlay).toBeVisible({ timeout: 4000 });
  await expect(overlay).toHaveAttribute("aria-label", /^Fonkie Chips de Chocolate Oscuro(?:\.|$)/);
  const opened = await page.evaluate(() => ({
    y:scrollY,
    top:document.querySelector(".fonkie-builder").getBoundingClientRect().top
  }));
  expect(Math.abs(opened.top - before.top)).toBeLessThanOrEqual(3);

  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0, { timeout: 1500 });
  await expectModalPageUnlocked(page);
  await page.waitForTimeout(80);
  const closed = await page.evaluate(() => {
    const builder = document.querySelector(".fonkie-builder").getBoundingClientRect();
    return { y:scrollY, top:builder.top, bottom:builder.bottom };
  });
  expect(Math.abs(closed.y - opened.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(closed.top - opened.top)).toBeLessThanOrEqual(2);
  expect(closed.top).toBeLessThan(900);
  expect(closed.bottom).toBeGreaterThan(0);
});

test("un filtro temprano desde scroll profundo deja visible la categoría elegida", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.flavors = [{
    ...state.builders.fonkies.flavors[0],
    name: "Chips de Chocolate Oscuro",
    inventoryKey: "fonkie-chips-oscuro",
    stockQuantity: 8
  }];
  await installGatedCatalogHydration(page, state, 1800);

  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator("#products .product")).toHaveCount(34);
  await expect(page.locator('[data-product-id="bottega-de-cecco-tortiglioni"]')).toBeVisible();
  const before = await page.evaluate(() => {
    const product = document.querySelector('[data-product-id="bottega-de-cecco-tortiglioni"]');
    const initialRect = product.getBoundingClientRect();
    window.scrollTo({
      top:window.scrollY + initialRect.top - ((window.innerHeight - initialRect.height) / 2),
      behavior:"instant"
    });
    const top = product.getBoundingClientRect().top;
    document.querySelector('.filter[data-filter="fonkies"]')?.click();
    return {
      y:scrollY,
      top,
      captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
    };
  });
  expect(before.y).toBeGreaterThan(1000);
  expect(before.top).toBeGreaterThan(0);
  expect(before.top).toBeLessThan(900);
  expect(before.captured).toBe(true);

  const fonkiesFilter = page.locator('.filter[data-filter="fonkies"]');
  await expect(fonkiesFilter).toHaveClass(/active/, { timeout: 4000 });
  await expect(fonkiesFilter).not.toHaveAttribute("aria-busy", /.+/);
  await expect(page.locator('.fonkie-gallery-card[data-inventory-key="fonkie-chips-oscuro"]')).toHaveCount(1);
  const after = await page.evaluate(() => {
    const builder = document.querySelector(".fonkie-builder").getBoundingClientRect();
    return { y:scrollY, top:builder.top, bottom:builder.bottom };
  });
  expect(after.top).toBeLessThan(900);
  expect(after.bottom).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.style.overflowAnchor)).toBe("");
});

test("la última navegación temprana descarta una apertura anterior sin dejar el catálogo bloqueado", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const media = document.querySelector("#products .product:not([hidden]):not(.hidden) .product-media");
      const filter = document.querySelector('.filter[data-filter="fonkies"]');
      media?.click();
      filter?.click();
      window.__earlyReplayNavigation = {
        mediaFound:Boolean(media),
        filterFound:Boolean(filter),
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true,
        expandedBeforeHydration:document.querySelectorAll(".product-expanded, .builder-flavor-flip-card").length
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");

  await expect.poll(() => page.evaluate(() => window.__earlyReplayNavigation)).toEqual({
    mediaFound:true,
    filterFound:true,
    captured:true,
    expandedBeforeHydration:0
  });
  await expect(page.locator('.filter[data-filter="fonkies"]')).toHaveClass(/active/, { timeout: 4_000 });
  await expect(page.locator(".fonkie-builder")).toBeVisible();
  await expect(page.locator("#emptyFilterState")).toBeHidden();
  await expect(page.locator(".product-expanded, .builder-flavor-flip-card")).toHaveCount(0);
  await expect(page.locator(".product-flip-backdrop, .builder-flavor-flip-backdrop")).toHaveCount(2);
  await expect(page.locator(".product-flip-backdrop")).toBeHidden();
  await expect(page.locator(".builder-flavor-flip-backdrop")).toBeHidden();
  await expect(page.locator("#backdrop")).not.toHaveClass(/open/);
  await expectModalPageUnlocked(page);
  await expect(page.locator("body")).not.toHaveClass(/locked/);
});

test("Stock de hoy pulsado durante la carga se ignora si la dueña lo cerró", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    ...createBuilderAvailabilityState(),
    settings: { productionWithElectricity: true, stockTodayOpen: false },
    operations: { verified: true, electricityEnabled: true }
  };
  await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const stockToday = document.querySelector('.filter[data-filter="immediate"]');
      stockToday?.click();
      window.__earlyStockToday = {
        found:Boolean(stockToday),
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true,
        activated:stockToday?.classList.contains("active") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");

  const stockToday = page.locator('.filter[data-filter="immediate"]');
  await expect.poll(() => page.evaluate(() => window.__earlyStockToday)).toEqual({
    found:true,
    captured:true,
    activated:false
  });
  await expect(stockToday).toBeHidden({ timeout: 4_000 });
  await expect(stockToday).not.toHaveClass(/active/);
  await expect(page.locator('.filter[data-filter="all"]')).toHaveClass(/active/);
  await expect(page.locator("#toast")).toContainText("Stock de hoy no está activo en este momento");
  await expect(page.locator("#emptyFilterState")).toBeHidden();
  await expect(page.locator(".fonkie-builder")).toBeVisible();
  await expect(page.locator(".product-expanded, .builder-flavor-flip-card")).toHaveCount(0);
  await expectModalPageUnlocked(page);

  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await expect(page.locator('.filter[data-filter="fomb"]')).toHaveClass(/active/);
  await expect(page.locator(".fomb-builder")).toBeVisible();
  await expect(page.locator("#emptyFilterState")).toBeHidden();
});

test("un agregado temprano conserva la presentación y el relleno elegidos al hidratar", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    version: 2,
    settings: { productionWithElectricity: true, stockTodayOpen: true },
    operations: { verified: true, electricityEnabled: true },
    products: [{
      id: "raviolis",
      category: "salado",
      name: "Raviolis",
      price: 15,
      image: "assets/ravioli-fontana-pro.jpg",
      description: "Raviolis congelados con relleno a elección.",
      ingredients: "Harina de arroz, harina de yuca, maicena, huevo, aceite de oliva y sal.",
      weight: "180 G / 300 G",
      availabilityMode: "available",
      status: "available",
      visible: true,
      sizeLabel: "Elige la presentación",
      sizes: [
        { name: "180 g", price: 15, status: "available" },
        { name: "300 g", price: 20, status: "available" }
      ],
      variantLabel: "Elige el relleno",
      variants: [
        { name: "Carne", status: "available" },
        { name: "Ricotta de cabra y espinaca", status: "available" }
      ]
    }],
    builders: {}
  };
  const { validationRequests } = await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const card = document.querySelector('#products .product[data-product-id="raviolis"]');
      const size = card?.querySelector(".product-size");
      const variant = card?.querySelector(".product-variant");
      if (size) {
        size.value = "300 g";
        size.dispatchEvent(new Event("change", { bubbles:true }));
      }
      if (variant) {
        variant.value = "Ricotta de cabra y espinaca";
        variant.dispatchEvent(new Event("change", { bubbles:true }));
      }
      card?.querySelector(".add")?.click();
      window.__earlyProductAdd = {
        cardFound:Boolean(card),
        size:size?.value || "",
        variant:variant?.value || "",
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");

  await expect.poll(() => page.evaluate(() => window.__earlyProductAdd)).toEqual({
    cardFound:true,
    size:"300 g",
    variant:"Ricotta de cabra y espinaca",
    captured:true
  });
  await expect.poll(() => page.evaluate(() => {
    const item = JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
      .find(candidate => candidate.productId === "raviolis");
    return item && {
      qty:item.qty,
      price:item.price,
      size:item.inventory?.size,
      variant:item.inventory?.variant
    };
  }), { timeout: 4_000 }).toEqual({
    qty: 1,
    price: 20,
    size: "300 g",
    variant: "Ricotta de cabra y espinaca"
  });
  await expect(page.locator("#cartCount")).toHaveText("1");
  expect(validationRequests.flatMap(payload => payload.checks || [])).toContainEqual(expect.objectContaining({
    kind: "product",
    productId: "raviolis",
    quantity: 1,
    size: "300 g",
    variant: "Ricotta de cabra y espinaca"
  }));
  await expectModalPageUnlocked(page);
});

test("una presentación elegida durante la carga no vuelve al valor inicial", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const { validationRequests } = await installGatedCatalogHydration(page, createRaviolisCatalogState());
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const card = document.querySelector('#products .product[data-product-id="raviolis"]');
      const size = card?.querySelector(".product-size");
      const variant = card?.querySelector(".product-variant");
      if (size) {
        size.value = "300 g";
        size.dispatchEvent(new Event("change", { bubbles:true }));
      }
      if (variant) {
        variant.value = "Ricotta de cabra y espinaca";
        variant.dispatchEvent(new Event("change", { bubbles:true }));
      }
      window.__earlyProductChoice = {
        found:Boolean(card),
        size:size?.value || "",
        variant:variant?.value || ""
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");
  await expect.poll(() => page.evaluate(() => window.__earlyProductChoice)).toEqual({
    found:true,
    size:"300 g",
    variant:"Ricotta de cabra y espinaca"
  });

  const card = page.locator('.product[data-product-id="raviolis"]');
  await expect(card).toHaveClass(/product-flip-ready/, { timeout: 4_000 });
  await expect(card.locator(".product-size")).toHaveValue("300 g");
  await expect(card.locator(".product-variant")).toHaveValue("Ricotta de cabra y espinaca");
  await card.locator(".add").click();
  await expect.poll(() => page.evaluate(() => {
    const item = JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
      .find(candidate => candidate.productId === "raviolis");
    return item && { qty:item.qty, price:item.price, size:item.inventory?.size, variant:item.inventory?.variant };
  })).toEqual({
    qty:1,
    price:20,
    size:"300 g",
    variant:"Ricotta de cabra y espinaca"
  });
  expect(validationRequests.flatMap(payload => payload.checks || [])).toContainEqual(expect.objectContaining({
    kind:"product",
    productId:"raviolis",
    quantity:1,
    size:"300 g",
    variant:"Ricotta de cabra y espinaca"
  }));
});

test("una cantidad temprana de Fomb conserva el tamaño de caja seleccionado", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fomb.flavors = [{
    ...state.builders.fomb.flavors[0],
    name: "Pistacho",
    inventoryKey: "fomb-pistacho",
    stockQuantity: 20
  }];
  const { validationRequests } = await installGatedCatalogHydration(page, state);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const size = document.querySelector('input[name="fombSize"][value="12"]');
      const row = document.querySelector('.fomb-flavor[data-flavor="Pistacho"]');
      if (size) {
        size.checked = true;
        size.dispatchEvent(new Event("change", { bubbles:true }));
      }
      row?.querySelector('[data-delta="1"]')?.click();
      window.__earlyFombQuantity = {
        rowFound:Boolean(row),
        sizeChecked:size?.checked === true,
        quantityBeforeHydration:row?.querySelector("output")?.textContent || "",
        captured:document.querySelector("#toast")?.textContent.includes("Preparando el menú") === true
      };
    }, { once:true });
  });

  await page.goto("http://fontana.localhost:8767/");

  await expect.poll(() => page.evaluate(() => window.__earlyFombQuantity)).toEqual({
    rowFound:true,
    sizeChecked:true,
    quantityBeforeHydration:"0",
    captured:true
  });
  const hydratedRow = page.locator('.fomb-flavor[data-inventory-key="fomb-pistacho"]');
  await expect(page.locator('input[name="fombSize"][value="12"]')).toBeChecked({ timeout: 4_000 });
  await expect(hydratedRow.locator("output")).toHaveText("1", { timeout: 4_000 });
  await expect(page.locator(".fomb-builder")).toHaveAttribute("data-quantity-pending", "false", { timeout: 4_000 });
  expect(validationRequests.flatMap(payload => payload.checks || [])).toContainEqual(expect.objectContaining({
    kind: "fomb",
    inventoryKey: "fomb-pistacho",
    quantity: 1
  }));
  await expect(page.locator("#fombChoiceCount")).toHaveText("1 elegido");
});

test("la ráfaga corregida durante el request conserva el máximo válido de Fonkies y Fomb", async ({ page }) => {
  const activity = await installDelayedBuilderStockApi(page, 350, 3);
  await page.goto("http://fontana.localhost:8767/");

  for (const builderCase of [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      row: '.fonkie-flavor[data-flavor="Fonkie con stock real"]',
      kind: "fonkies"
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      row: '.fomb-flavor[data-flavor="Fomb con cantidad cargada"]',
      kind: "fomb"
    }
  ]) {
    await page.getByRole("button", { name: builderCase.filter }).click();
    await openFlavorChoice(page, builderCase.builder);
    const row = page.locator(builderCase.row);
    const requestsBefore = activity.requests.length;
    await row.locator('[data-delta="1"]').evaluate(button => {
      for (let index = 0; index < 4; index += 1) button.click();
    });
    await expect(row.locator("output")).toHaveText("4", { timeout: 180 });
    await expect.poll(() => activity.requests.length).toBeGreaterThan(requestsBefore);
    expect(activity.requests.at(-1).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: builderCase.kind, quantity: 4 })
    ]));

    await row.locator('[data-delta="-1"]').evaluate(button => button.click());
    await expect(row.locator("output")).toHaveText("3", { timeout: 180 });
    await expect(page.locator(builderCase.builder)).toHaveAttribute("data-quantity-pending", "false", { timeout: 3_000 });
    await expect(row.locator("output")).toHaveText("3");
    expect(activity.requests.slice(requestsBefore).some(request => request.checks.some(check => (
      check.kind === builderCase.kind && Number(check.quantity) === 3
    )))).toBe(true);
  }
});

test("Agregar caja conserva su snapshot y checkout espera la validación en Fonkies y Fomb", async ({ page }) => {
  const stockApi = await installGatedBuilderCommitApi(page);
  const builderCases = [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      row: '.fonkie-flavor[data-flavor="Fonkie con stock real"]',
      flavor: "Fonkie con stock real",
      kind: "fonkies",
      add: "#addFonkieBox",
      total: "#fonkieTotal",
      changedPrice: "REF 18,50",
      id: /^fonkie-box-v2-/,
      inventory: { kind: "fonkies", preorder: false }
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      row: '.fomb-flavor[data-flavor="Fomb con cantidad cargada"]',
      flavor: "Fomb con cantidad cargada",
      kind: "fomb",
      add: "#addFombBox",
      total: "#fombTotal",
      changedPrice: "REF 18,50",
      id: /^fomb-box-v2-4-0-/,
      inventory: { kind: "fomb", boxSize: 4, extraCount: 0, preorder: false }
    }
  ];

  for (const [index, builderCase] of builderCases.entries()) {
    if (index) await page.evaluate(() => localStorage.removeItem("fontana-cart-v1"));
    await page.goto("http://fontana.localhost:8767/");
    await page.getByRole("button", { name: builderCase.filter }).click();
    await openFlavorChoice(page, builderCase.builder);
    const row = page.locator(builderCase.row);
    const plus = row.locator('[data-delta="1"]');
    await plus.evaluate(button => {
      for (let quantity = 0; quantity < 4; quantity += 1) button.click();
    });
    await expect(page.locator(builderCase.builder)).toHaveAttribute("data-quantity-pending", "false", { timeout: 3_000 });
    await expect(row.locator("output")).toHaveText("4");
    await expect(page.locator(builderCase.total)).toContainText("REF 15,00");

    const gatesBefore = stockApi.gates.length;
    stockApi.gateNext();
    await page.locator(builderCase.add).click();
    await expect.poll(() => stockApi.gates.length).toBe(gatesBefore + 1);
    const commitGate = stockApi.gates.at(-1);
    expect(commitGate.payload.checks).toContainEqual(expect.objectContaining({
      kind: builderCase.kind,
      flavor: builderCase.flavor,
      quantity: 4
    }));

    await plus.click();
    await expect(row.locator("output")).toHaveText("5", { timeout: 180 });
    await expect(page.locator(builderCase.total)).toContainText(builderCase.changedPrice);
    await page.locator("#cartButton").click();
    await expect(page.locator("#cartCount")).toHaveText("0");
    await page.locator("#continueCheckout").click();
    await expect(page.locator("#checkoutForm")).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]"))).toEqual([]);

    commitGate.release();
    await expect(page.locator("#checkoutForm")).toBeVisible({ timeout: 3_000 });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]"));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      id: expect.stringMatching(builderCase.id),
      name: expect.stringContaining("Caja de 4"),
      price: 15,
      qty: 1,
      inventory: builderCase.inventory
    });
    expect(stored[0].inventory.flavors).toEqual([
      expect.objectContaining({ name: builderCase.flavor, qty: 4, preorder: false })
    ]);
  }
});

test("la ráfaga ampliada acepta más y menos durante una validación pendiente", async ({ page }) => {
  const activity = await installDelayedBuilderStockApi(page);
  await page.goto("http://fontana.localhost:8767/");
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();

  const flavorName = "Fonkie con stock real";
  const source = page.locator(`.fonkie-gallery-card[data-flavor="${flavorName}"]`);
  const sourceOutput = page.locator(`.fonkie-flavor[data-flavor="${flavorName}"] output`);
  await source.click();
  const overlay = page.locator(".builder-flavor-flip-card");
  const output = overlay.locator(".builder-flavor-quantity-output");
  const plus = overlay.getByRole("button", { name: `Sumar ${flavorName}` });
  const minus = overlay.getByRole("button", { name: `Restar ${flavorName}` });

  await plus.evaluate(button => {
    for (let index = 0; index < 4; index += 1) button.click();
  });
  await expect(output).toHaveText("4", { timeout: 180 });
  await expect.poll(() => activity.started).toBeGreaterThan(0);
  expect(activity.completed).toBe(0);
  await expect(overlay.locator(".builder-flavor-expanded-actions")).toHaveAttribute("aria-busy", "true");
  await expect(plus).toBeEnabled();
  await expect(minus).toBeEnabled();

  await plus.evaluate(button => {
    for (let index = 0; index < 4; index += 1) button.click();
  });
  await minus.evaluate(button => {
    for (let index = 0; index < 3; index += 1) button.click();
  });
  await expect(output).toHaveText("5", { timeout: 180 });
  await expect(sourceOutput).toHaveText("5");
  expect(activity.completed).toBe(0);

  await expect(overlay.locator(".builder-flavor-expanded-actions")).toHaveAttribute("aria-busy", "false", { timeout: 3_000 });
  await expect(output).toHaveText("5");
  await expect(sourceOutput).toHaveText("5");
  expect(activity.completed).toBeGreaterThan(0);
});

test("la ráfaga del carrito conserva todos los clics de más y menos", async ({ page }) => {
  const activity = await installDelayedBuilderStockApi(page);
  await page.addInitScript(cart => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify(cart));
  }, [{
    id: "fonkie-box-fast-clicks",
    productId: "fonkie-box",
    name: "Caja de 4 Fonkies · Un sabor",
    price: 15,
    image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
    choices: "4 Fonkie con stock real · ENTREGA INMEDIATA",
    inventory: {
      kind: "fonkies",
      flavors: [{ name: "Fonkie con stock real", qty: 4, preorder: false, stockState: "immediate" }],
      preorder: false,
      availability: "immediate"
    },
    qty: 1
  }]);
  await page.goto("http://fontana.localhost:8767/");
  await page.locator("#cartButton").click();

  const item = page.locator(".cart-item").filter({ hasText: "Caja de 4 Fonkies" });
  await item.getByRole("button", { name: "Sumar" }).evaluate(button => {
    for (let index = 0; index < 6; index += 1) button.click();
  });
  await expect(item.locator(".qty b")).toHaveText("7", { timeout: 180 });
  await expect(page.locator("#cartCount")).toHaveText("7");
  await expect.poll(() => activity.started).toBeGreaterThan(0);
  expect(activity.completed).toBe(0);

  await item.getByRole("button", { name: "Restar" }).evaluate(button => {
    for (let index = 0; index < 3; index += 1) button.click();
  });
  await expect(item.locator(".qty b")).toHaveText("4", { timeout: 180 });
  await expect(page.locator("#cartCount")).toHaveText("4");
  expect(activity.completed).toBe(0);

  await expect.poll(() => activity.completed).toBeGreaterThan(0);
  await expect(item.locator(".qty b")).toHaveText("4");
  await expect(page.locator("#cartCount")).toHaveText("4");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1"))[0].qty)).toBe(4);
});

test("las tarjetas disponibles conservan la compra al frente y giran físicamente al ampliarse", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await stubNonessentialImages(page);
  await openPreview(page);
  const card = page.locator('[data-product-id="agua-minalba-600"]');
  await expect(card).toHaveClass(/product-flip-ready/, { timeout: 30_000 });
  const productCount = await page.locator(".product").count();
  await expect(page.locator(".product.product-flip-ready")).toHaveCount(productCount);
  const front = card.locator(".product-front");
  const back = card.locator(".product-back");

  await expect(front).toBeVisible();
  await expect(back).toHaveAttribute("aria-hidden", "true");
  await expect(front.locator(".product-safety")).toBeVisible();
  await expect(card).not.toHaveClass(/product-preorder/);
  await expect(front.locator(".product-quantity-control")).toBeVisible();
  await expect(front.locator(".add")).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  const compactBox = await card.boundingBox();
  const openingBox = await front.locator(".product-media").evaluate(element => {
    element.click();
    const cardElement = element.closest(".product");
    const box = cardElement.getBoundingClientRect();
    return { width: box.width, height: box.height, x: box.x, y: box.y };
  });
  expect(Math.abs(openingBox.width - compactBox.width)).toBeLessThanOrEqual(3);
  expect(Math.abs(openingBox.height - compactBox.height)).toBeLessThanOrEqual(3);
  expect(Math.abs(openingBox.x - compactBox.x)).toBeLessThanOrEqual(3);
  expect(Math.abs(openingBox.y - compactBox.y)).toBeLessThanOrEqual(3);
  await expect(card).toHaveClass(/product-flipped/);
  await expect(back.locator(".product-expanded-media")).toHaveAttribute("aria-expanded", "true");
  await seekPhysicalCardTurn(card);
  const physicalTurn = await card.evaluate(element => ({
    outerTransform: getComputedStyle(element).transform,
    innerTransform: getComputedStyle(element.querySelector(".product-flip-inner")).transform,
    width: element.getBoundingClientRect().width
  }));
  expect(physicalTurn.outerTransform).not.toBe("none");
  expect(physicalTurn.innerTransform).toBe("none");
  expect(physicalTurn.width).toBeLessThan(compactBox.width * 0.45);
  await page.screenshot({ path: testInfo.outputPath("tarjeta-giro-fisico-mitad-movil.png"), fullPage: false });
  await resumePhysicalCardTurn(card);
  await page.waitForTimeout(520);
  await expect(back).toBeVisible();
  await expect(front).toBeHidden();
  await expect(back.locator(".product-expanded-media img")).toBeVisible();
  await expect(back.locator(".product-safety")).toBeVisible();
  await expect(back.locator(".add")).toBeVisible();
  const expandedBox = await card.boundingBox();
  expect(expandedBox.width).toBeGreaterThan(compactBox.width * 1.3);
  expect(expandedBox.height).toBeGreaterThan(compactBox.height * 1.25);
  expect(expandedBox.width).toBeLessThanOrEqual(334);
  expect(expandedBox.height).toBeLessThanOrEqual(740);
  expect(expandedBox.x).toBeGreaterThanOrEqual(27);
  expect(expandedBox.y).toBeGreaterThanOrEqual(51);

  const expandedPlus = back.locator(".add");
  const expandedMinus = back.locator(".product-minus");
  const expandedQuantity = back.locator(".product-menu-qty");
  await expandedPlus.click();
  await expect(expandedQuantity).toHaveText("1");
  await expect(expandedMinus).toBeVisible();
  await expect(card).toHaveClass(/product-expanded/);
  await expect(card).not.toHaveClass(/product-expanded-closing/);
  await expandedMinus.click();
  await expect(page.locator("#cartCount")).toHaveText("0");
  await expect(expandedMinus).toBeHidden();
  await expect(card).toHaveClass(/product-expanded/);
  await expect(card).not.toHaveClass(/product-expanded-closing/);

  await back.locator(".product-expanded-media").click();
  await expect(card).toHaveClass(/product-expanded-closing/);
  await seekPhysicalCardTurn(card);
  const physicalReturn = await card.evaluate(element => ({
    outerTransform: getComputedStyle(element).transform,
    innerTransform: getComputedStyle(element.querySelector(".product-flip-inner")).transform,
    width: element.getBoundingClientRect().width
  }));
  expect(physicalReturn.outerTransform).not.toBe("none");
  expect(physicalReturn.innerTransform).toBe("none");
  expect(physicalReturn.width).toBeLessThan(expandedBox.width * 0.45);
  await expect(card).toHaveClass(/product-expanded-closing/);
  await resumePhysicalCardTurn(card);
  await expect(card).not.toHaveClass(/product-expanded/, { timeout: 1200 });
  await expect(front.locator(".product-media")).toBeFocused();

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.reload();
  const desktopCard = page.locator('[data-product-id="agua-minalba-600"]');
  await expect(desktopCard).toHaveClass(/product-flip-ready/, { timeout: 30_000 });
  const desktopCompactBox = await desktopCard.boundingBox();
  await desktopCard.locator(".product-front .product-media").click();
  await expect(desktopCard).toHaveClass(/product-flipped/);
  await seekPhysicalCardTurn(desktopCard);
  const desktopPhysicalTurn = await desktopCard.evaluate(element => ({
    outerTransform: getComputedStyle(element).transform,
    innerTransform: getComputedStyle(element.querySelector(".product-flip-inner")).transform,
    width: element.getBoundingClientRect().width
  }));
  expect(desktopPhysicalTurn.outerTransform).not.toBe("none");
  expect(desktopPhysicalTurn.innerTransform).toBe("none");
  expect(desktopPhysicalTurn.width).toBeLessThan(desktopCompactBox.width * 0.5);
  await page.screenshot({ path: testInfo.outputPath("tarjeta-giro-fisico-mitad-escritorio.png"), fullPage: false });
  await resumePhysicalCardTurn(desktopCard);
  await page.waitForTimeout(520);
  const desktopExpandedBox = await desktopCard.boundingBox();
  expect(desktopExpandedBox.width).toBeGreaterThan(desktopCompactBox.width * 2.2);
  expect(desktopExpandedBox.width).toBeLessThanOrEqual(1040);
  expect(desktopExpandedBox.height).toBeLessThanOrEqual(640);
  expect(desktopExpandedBox.width / desktopExpandedBox.height).toBeGreaterThan(1.5);
  expect(desktopExpandedBox.x).toBeGreaterThanOrEqual(79);
  expect(desktopExpandedBox.y).toBeGreaterThanOrEqual(59);
  const desktopBack = desktopCard.locator(".product-back");
  await desktopBack.locator(".add").click();
  await expect(desktopBack.locator(".product-menu-qty")).toHaveText("1");
  await expect(desktopCard).toHaveClass(/product-expanded/);
  await expect(desktopCard).not.toHaveClass(/product-expanded-closing/);
  await desktopBack.locator(".product-minus").click();
  await expect(page.locator("#cartCount")).toHaveText("0");
  await expect(desktopCard).toHaveClass(/product-expanded/);
  await expect(desktopCard).not.toHaveClass(/product-expanded-closing/);
  await page.locator(".product-flip-backdrop").click({ position: { x: 4, y: 4 } });
  await expect(desktopCard).not.toHaveClass(/product-flipped/);
});

test("la vista ampliada de escritorio muestra mejor la foto y todos los ingredientes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const desktopCases = [
    { width: 1280, height: 800, selector: '[data-id="naranja"]' },
    { width: 1440, height: 900, selector: '[data-id="pistacho-clasico"]' },
    { width: 1024, height: 768, selector: '[data-product-id="raviolis"]' },
    { width: 960, height: 768, selector: '[data-product-id="raviolis"]' }
  ];

  for (const item of desktopCases) {
    await page.setViewportSize({ width: item.width, height: item.height });
    await openPreview(page);
    const card = page.locator(item.selector);
    const sourceIngredients = await card.getAttribute("data-ingredients");
    await expect(card.locator(".product-front .product-safety")).not.toHaveAttribute("open", "");
    await openProductCard(page, card);

    const back = card.locator(".product-back");
    const ingredients = back.locator(".product-expanded-ingredients");
    await expect(ingredients).toBeVisible();
    await expect(ingredients.locator("h4")).toHaveText("Ingredientes");
    await expect(ingredients.locator("div")).toBeVisible();
    await expect(ingredients).toContainText(sourceIngredients);
    await expect(back.locator(".product-safety")).toBeHidden();
    await expect(back).toBeFocused();

    const layout = await card.evaluate(element => {
      const cardBox = element.getBoundingClientRect();
      const back = element.querySelector(".product-back");
      const media = back.querySelector(".product-expanded-media").getBoundingClientRect();
      const bodyElement = back.querySelector(".product-expanded-body");
      const body = bodyElement.getBoundingClientRect();
      const ingredientsBox = back.querySelector(".product-expanded-ingredients").getBoundingClientRect();
      const ingredientsTextElement = back.querySelector(".product-expanded-ingredients div");
      const ingredientsText = ingredientsTextElement.getBoundingClientRect();
      const footer = back.querySelector(".product-footer").getBoundingClientRect();
      const image = back.querySelector(".product-expanded-media img");
      const imageBox = image.getBoundingClientRect();
      const sourceRatio = image.naturalWidth / image.naturalHeight;
      const mediaRatio = media.width / media.height;
      return {
        card: { x: cardBox.x, y: cardBox.y, right: cardBox.right, bottom: cardBox.bottom, width: cardBox.width, height: cardBox.height },
        media: { x: media.x, y: media.y, right: media.right, width: media.width, height: media.height, ratio: mediaRatio },
        body: { x: body.x, y: body.y, width: body.width, height: body.height, clientHeight: bodyElement.clientHeight, scrollHeight: bodyElement.scrollHeight },
        ingredients: { top: ingredientsBox.top, bottom: ingredientsBox.bottom, height: ingredientsBox.height },
        ingredientsText: {
          top: ingredientsText.top,
          bottom: ingredientsText.bottom,
          clientHeight: ingredientsTextElement.clientHeight,
          scrollHeight: ingredientsTextElement.scrollHeight
        },
        footer: { top: footer.top, bottom: footer.bottom },
        image: {
          x: imageBox.x,
          y: imageBox.y,
          width: imageBox.width,
          height: imageBox.height,
          naturalWidth: image.naturalWidth,
          naturalHeight: image.naturalHeight,
          objectFit: getComputedStyle(image).objectFit,
          transform: getComputedStyle(image).transform,
          visibleFraction: Math.min(mediaRatio / sourceRatio, sourceRatio / mediaRatio)
        },
        pageOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      };
    });

    expect(layout.card.width).toBeGreaterThanOrEqual(Math.min(1000, item.width - 96));
    expect(layout.card.width / layout.card.height).toBeGreaterThan(1.3);
    expect(layout.card.x).toBeGreaterThanOrEqual(47);
    expect(layout.card.y).toBeGreaterThanOrEqual(47);
    expect(layout.card.right).toBeLessThanOrEqual(item.width - 47);
    expect(layout.card.bottom).toBeLessThanOrEqual(item.height - 47);
    expect(layout.media.width / layout.card.width).toBeGreaterThan(0.57);
    expect(layout.media.ratio).toBeGreaterThanOrEqual(item.width < 1100 ? 0.75 : 0.9);
    expect(Math.abs(layout.media.height - (layout.card.height - 2))).toBeLessThanOrEqual(2);
    expect(Math.abs(layout.media.right - layout.body.x)).toBeLessThanOrEqual(2);
    expect(layout.ingredients.height).toBeGreaterThan(130);
    expect(layout.ingredients.top).toBeGreaterThanOrEqual(layout.body.y);
    expect(layout.ingredients.bottom).toBeLessThanOrEqual(layout.footer.top);
    expect(layout.ingredientsText.top).toBeGreaterThanOrEqual(layout.ingredients.top);
    expect(layout.ingredientsText.bottom).toBeLessThanOrEqual(layout.ingredients.bottom);
    expect(layout.ingredientsText.scrollHeight).toBeLessThanOrEqual(layout.ingredientsText.clientHeight + 1);
    expect(layout.footer.top - layout.ingredients.bottom).toBeLessThanOrEqual(24);
    expect(layout.body.scrollHeight).toBeLessThanOrEqual(layout.body.clientHeight + 2);
    expect(layout.image.naturalWidth).toBeGreaterThanOrEqual(1200);
    expect(layout.image.naturalHeight).toBeGreaterThanOrEqual(1000);
    expect(layout.image.objectFit).toBe("cover");
    expect(layout.image.transform).toBe("none");
    expect(Math.abs(layout.image.x - layout.media.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.image.y - layout.card.y - 1)).toBeLessThanOrEqual(2);
    expect(Math.abs(layout.image.width - layout.media.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.image.height - layout.media.height)).toBeLessThanOrEqual(1);
    expect(layout.image.visibleFraction).toBeGreaterThanOrEqual(item.width < 1100 ? 0.57 : 0.65);
    expect(layout.pageOverflow).toBeLessThanOrEqual(0);

    await closeProductCard(page);
    await expect(card.locator(".product-front .product-safety")).toBeVisible();
    await expect(card.locator(".product-front .product-safety")).not.toHaveAttribute("open", "");
    await expect(card.locator(".product-front .product-expanded-ingredients")).toBeHidden();
    await expect(card.locator(".product-front .product-media")).toBeFocused();
  }

  await page.setViewportSize({ width: 959, height: 768 });
  await openPreview(page);
  const tabletCard = page.locator('[data-id="naranja"]');
  await openProductCard(page, tabletCard);
  await expect(tabletCard.locator(".product-back .product-expanded-ingredients")).toBeHidden();
  await expect(tabletCard.locator(".product-back .product-safety")).toBeVisible();
  const tabletBox = await tabletCard.boundingBox();
  expect(tabletBox.width).toBeLessThanOrEqual(620);
  await closeProductCard(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const mobileCard = page.locator('[data-id="naranja"]');
  const compactBox = await mobileCard.boundingBox();
  await openProductCard(page, mobileCard);
  await expect(mobileCard.locator(".product-back .product-expanded-ingredients")).toBeHidden();
  await expect(mobileCard.locator(".product-back .product-safety")).toBeVisible();
  await expect(mobileCard.locator(".product-back .product-safety")).not.toHaveAttribute("open", "");
  const mobileLayout = await mobileCard.evaluate(element => {
    const card = element.getBoundingClientRect();
    const media = element.querySelector(".product-expanded-media").getBoundingClientRect();
    const body = element.querySelector(".product-expanded-body").getBoundingClientRect();
    return { card, media, body, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(mobileLayout.card.width).toBeLessThanOrEqual(334);
  expect(Math.abs(mobileLayout.media.width - (mobileLayout.card.width - 2))).toBeLessThanOrEqual(2);
  expect(mobileLayout.media.bottom).toBeLessThanOrEqual(mobileLayout.body.top + 2);
  expect(mobileLayout.overflow).toBeLessThanOrEqual(0);
  await closeProductCard(page);
  await expect.poll(async () => {
    const restoredBox = await mobileCard.boundingBox();
    return Math.max(
      Math.abs(restoredBox.width - compactBox.width),
      Math.abs(restoredBox.height - compactBox.height)
    );
  }).toBeLessThanOrEqual(1);
  await expect(mobileCard.locator(".product-front .product-safety")).not.toHaveAttribute("open", "");
});

test("Fonkies y Fomb giran como tarjetas completas sin perder selección ni scroll", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await expect(page.locator(".product-expand-hint")).toHaveCount(0);
  await expect(page.getByText("Toca la foto para cerrar", { exact: true })).toHaveCount(0);

  const cases = [
    {
      filter: "Fonkies · Galletas",
      card: ".fonkie-gallery-card",
      row: ".fonkie-flavor",
      screenshot: "fonkie-giro-fisico-mitad-movil.png"
    },
    {
      filter: "Fomb · Bombones",
      card: ".builder-gallery-card",
      row: ".fomb-flavor",
      screenshot: "fomb-giro-fisico-mitad-movil.png"
    }
  ];

  for (const item of cases) {
    await page.getByRole("button", { name: item.filter }).click();
    const source = page.locator(item.card).first();
    await source.scrollIntoViewIfNeeded();
    const baseline = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    await source.click();
    await expect(source).toHaveAttribute("aria-expanded", "true");
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible();
    await overlay.evaluate(element => {
      element.getAnimations({ subtree: true }).forEach(animation => {
        animation.pause();
        animation.currentTime = 0;
      });
    });
    const compactImageBox = await source.locator("img").boundingBox();
    const openingImageBox = await overlay.locator(".builder-flavor-flip-front img").boundingBox();
    expect(Math.abs((openingImageBox.x + openingImageBox.width / 2) - (compactImageBox.x + compactImageBox.width / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs((openingImageBox.y + openingImageBox.height / 2) - (compactImageBox.y + compactImageBox.height / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(openingImageBox.width - compactImageBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(openingImageBox.height - compactImageBox.height)).toBeLessThanOrEqual(1);
    await overlay.evaluate(element => element.getAnimations({ subtree: true }).forEach(animation => animation.play()));
    await seekPhysicalCardTurn(overlay);
    const physicalTurn = await overlay.evaluate(element => ({
      outerTransform: getComputedStyle(element).transform,
      innerTransform: getComputedStyle(element.querySelector(".builder-flavor-flip-inner")).transform,
      opacity: Number.parseFloat(getComputedStyle(element).opacity)
    }));
    expect(physicalTurn.outerTransform).not.toBe("none");
    expect(physicalTurn.innerTransform).toBe("none");
    expect(physicalTurn.opacity).toBeLessThanOrEqual(.03);
    await page.screenshot({ path: testInfo.outputPath(item.screenshot), fullPage: false });
    await resumePhysicalCardTurn(overlay);
    await page.waitForTimeout(520);
    await expect(overlay.locator(".builder-flavor-expanded-media img")).toBeVisible();
    await expect(overlay.locator(".builder-flavor-expanded-media img")).toHaveCSS("object-fit", "contain");
    const expandedMediaRatio = await overlay.locator(".builder-flavor-expanded-media").evaluate(element => {
      return element.clientWidth / element.clientHeight;
    });
    expect(expandedMediaRatio).toBeGreaterThan(.98);
    expect(expandedMediaRatio).toBeLessThan(1.02);
    const expandedImageBox = await overlay.locator(".builder-flavor-expanded-media img").boundingBox();
    expect(expandedImageBox.width).toBeGreaterThan(compactImageBox.width);
    expect(expandedImageBox.height).toBeGreaterThan(compactImageBox.height);
    await expect(overlay.locator(".builder-flavor-expanded-details h3")).not.toBeEmpty();
    const expandedLayout = await expectExpandedFlavorLayoutFits(overlay);
    expect(expandedLayout.detailsHeight).toBeGreaterThan(150);
    await expectModalPageLocked(page, baseline.y);

    await overlay.locator(".builder-flavor-expanded-media").click();
    await expect(overlay).toHaveClass(/builder-flavor-flip-closing/);
    await seekPhysicalCardTurn(overlay);
    const physicalReturn = await overlay.evaluate(element => ({
      outerTransform: getComputedStyle(element).transform,
      innerTransform: getComputedStyle(element.querySelector(".builder-flavor-flip-inner")).transform,
      opacity: Number.parseFloat(getComputedStyle(element).opacity),
      backdropOpacity: Number.parseFloat(getComputedStyle(document.querySelector(".builder-flavor-flip-backdrop")).opacity)
    }));
    expect(physicalReturn.outerTransform).not.toBe("none");
    expect(physicalReturn.innerTransform).toBe("none");
    expect(physicalReturn.opacity).toBeLessThanOrEqual(.03);
    expect(physicalReturn.backdropOpacity).toBeGreaterThan(0.7);
    await resumePhysicalCardTurn(overlay);
    await expect(overlay).toHaveCount(0, { timeout: 1300 });
    await expectModalPageUnlocked(page);
    await expect(source).toHaveAttribute("aria-expanded", "false");
    const restoredAfterPhotoClose = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    expect(Math.abs(restoredAfterPhotoClose.x - baseline.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(restoredAfterPhotoClose.y - baseline.y)).toBeLessThanOrEqual(1);

    await source.click();
    await expect(overlay).toBeVisible();
    await page.waitForTimeout(920);
    const output = page.locator(`${item.row} output`).first();
    const previous = Number(await output.textContent());
    const expandedOutput = overlay.locator(".builder-flavor-quantity-output");
    const expandedMinus = overlay.getByRole("button", { name: /^Restar / });
    const expandedPlus = overlay.getByRole("button", { name: /^Sumar / });
    await expect(expandedOutput).toHaveText(String(previous));
    await expandedPlus.focus();
    await expandedPlus.press("Enter");
    await expect(overlay).toHaveCount(1);
    await expect(expandedOutput).toHaveText(String(previous + 1));
    await expect(output).toHaveText(String(previous + 1));
    await expect(expandedPlus).toBeFocused();
    await expandedMinus.click();
    await expect(overlay).toHaveCount(1);
    await expect(expandedOutput).toHaveText(String(previous));
    await expect(output).toHaveText(String(previous));
    await expandedPlus.click();
    await expect(expandedOutput).toHaveText(String(previous + 1));
    await expect(output).toHaveText(String(previous + 1));
    const done = overlay.locator(".builder-flavor-done");
    await expect(overlay.locator(".builder-flavor-expanded-actions")).toHaveAttribute("aria-busy", "false");
    await expect(done).toBeEnabled();
    await done.focus();
    await page.keyboard.press("Tab");
    await expect(overlay.locator(".builder-flavor-expanded-media")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(done).toBeFocused();
    await done.click();
    await expect(overlay).toHaveClass(/builder-flavor-flip-closing/);
    await expect(overlay).toHaveCount(0);
    await expect(source).toHaveAttribute("aria-expanded", "false");
    const restored = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    expect(Math.abs(restored.x - baseline.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(restored.y - baseline.y)).toBeLessThanOrEqual(1);
  }
});

test("el cierre retira el fondo sin repintar ni reposicionar el menú", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);

  for (const item of [
    { filter: "Fonkies · Galletas", card: ".fonkie-gallery-card", backdrop: ".builder-flavor-flip-backdrop" },
    { filter: "Fomb · Bombones", card: ".builder-gallery-card", backdrop: ".builder-flavor-flip-backdrop" }
  ]) {
    await page.getByRole("button", { name: item.filter }).click();
    const source = page.locator(item.card).first();
    await source.scrollIntoViewIfNeeded();
    const frameBefore = await page.evaluate(() => {
      const nav = document.querySelector("#nav").getBoundingClientRect();
      const filters = document.querySelector(".filters").getBoundingClientRect();
      return { scrollY, navTop: nav.top, navBottom: nav.bottom, filtersTop: filters.top, filtersBottom: filters.bottom };
    });
    await source.click();
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible();
    await expectModalPageLocked(page, frameBefore.scrollY);
    const frameWhileOpen = await page.evaluate(() => {
      const nav = document.querySelector("#nav").getBoundingClientRect();
      const filters = document.querySelector(".filters").getBoundingClientRect();
      return { scrollY, navTop: nav.top, navBottom: nav.bottom, filtersTop: filters.top, filtersBottom: filters.bottom };
    });
    expect(frameWhileOpen).toEqual(frameBefore);
    await page.waitForTimeout(920);
    await page.evaluate(backdropSelector => {
      const backdrop = document.querySelector(backdropSelector);
      const originalCancel = Animation.prototype.cancel;
      const originalScrollTo = window.scrollTo.bind(window);
      window.__fontanaBackdropCancelStates = [];
      window.__fontanaCloseScrollCalls = [];
      Animation.prototype.cancel = function patchedCancel() {
        if (this.effect?.target === backdrop) {
          window.__fontanaBackdropCancelStates.push({
            hidden: backdrop.hidden,
            inlineOpacity: backdrop.style.opacity,
            visibleClass: backdrop.classList.contains("visible")
          });
        }
        return originalCancel.call(this);
      };
      window.scrollTo = (...args) => {
        window.__fontanaCloseScrollCalls.push(args);
        return originalScrollTo(...args);
      };
      window.__restoreFontanaAnimationCancel = () => {
        Animation.prototype.cancel = originalCancel;
        window.scrollTo = originalScrollTo;
      };
    }, item.backdrop);
    await overlay.locator(".builder-flavor-expanded-media").click();
    await expect(overlay).toHaveCount(0, { timeout: 1300 });
    const closeLifecycle = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const states = window.__fontanaBackdropCancelStates;
      const scrollCalls = window.__fontanaCloseScrollCalls;
      window.__restoreFontanaAnimationCancel?.();
      delete window.__restoreFontanaAnimationCancel;
      delete window.__fontanaBackdropCancelStates;
      delete window.__fontanaCloseScrollCalls;
      return { states, scrollCalls };
    });
    expect(closeLifecycle.states).toHaveLength(1);
    expect(closeLifecycle.states[0]).toEqual({
      hidden: true,
      inlineOpacity: "0",
      visibleClass: false
    });
    expect(closeLifecycle.scrollCalls).toHaveLength(0);
    await expect(page.locator(item.backdrop)).toBeHidden();
    await expectModalPageUnlocked(page);
    await expect(page.locator("html")).toHaveClass(/modal-hover-guard/);
    const frameAfter = await page.evaluate(() => {
      const nav = document.querySelector("#nav").getBoundingClientRect();
      const filters = document.querySelector(".filters").getBoundingClientRect();
      return { scrollY, navTop: nav.top, navBottom: nav.bottom, filtersTop: filters.top, filtersBottom: filters.bottom };
    });
    expect(frameAfter).toEqual(frameBefore);
    await page.mouse.move(1, 1);
    await expect(page.locator("html")).not.toHaveClass(/modal-hover-guard/);
  }
});

test("la tarjeta espera la validación antes de cerrar y reabre con la cantidad confirmada", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));

  let releaseValidation;
  let markValidationStarted;
  const validationGate = new Promise(resolve => { releaseValidation = resolve; });
  const validationStarted = new Promise(resolve => { markValidationStarted = resolve; });
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", async route => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
      return;
    }
    markValidationStarted();
    await validationGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ ok: true })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  const flavorName = "Fonkie con stock real";
  const source = page.locator(`.fonkie-gallery-card[data-flavor="${flavorName}"]`);
  const sourceOutput = page.locator(`.fonkie-flavor[data-flavor="${flavorName}"] output`);
  await source.scrollIntoViewIfNeeded();
  await source.click();
  const overlay = page.locator(".builder-flavor-flip-card");
  const plus = overlay.getByRole("button", { name: `Sumar ${flavorName}` });
  await expect(overlay).toBeVisible();
  await plus.focus();
  await plus.press("Enter");
  await validationStarted;
  await expect(overlay.locator(".builder-flavor-expanded-actions")).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Tab");
  await expect(overlay.locator(".builder-flavor-expanded-media")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(1);
  await expect(overlay).not.toHaveClass(/builder-flavor-flip-closing/);
  releaseValidation();
  await expect(sourceOutput).toHaveText("1");
  await expect(overlay).toHaveCount(0);

  await source.click();
  await expect(overlay).toBeVisible();
  await expect(overlay.locator(".builder-flavor-quantity-output")).toHaveText("1");
  await overlay.locator(".builder-flavor-done").click();
  await expect(overlay).toHaveCount(0);
});

test("el cierre no activa por accidente un filtro que queda debajo de la foto", async ({ page }) => {
  test.setTimeout(60_000);
  await stubNonessentialImages(page);
  await installExpandedFlavorLayoutCatalog(page);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1366, height: 900 }
  ]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
    await expect(page.locator(".fonkie-gallery-card").first()).toHaveAttribute("role", "button", { timeout: 30_000 });
    await page.locator(".filters").evaluate((filters, viewportHeight) => {
      const rect = filters.getBoundingClientRect();
      window.scrollTo({
        top: window.scrollY + rect.top - (viewportHeight * 0.28),
        behavior: "instant"
      });
    }, viewport.height);

    // Open without Playwright auto-scrolling the source. This deliberately
    // leaves the filter row behind the expanded photo, matching the real
    // pointer hit-test that used to paint a second filter as active on close.
    await page.locator(".fonkie-gallery-card").first().evaluate(element => element.click());
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible();
    await page.waitForTimeout(920);
    const hit = await page.evaluate(() => {
      const media = document.querySelector(".builder-flavor-expanded-media")?.getBoundingClientRect();
      const active = document.querySelector(".filter.active");
      if (!media || !active) return null;
      for (const filter of document.querySelectorAll(".filter:not(.active)")) {
        const rect = filter.getBoundingClientRect();
        const left = Math.max(media.left, rect.left, 0);
        const right = Math.min(media.right, rect.right, innerWidth);
        const top = Math.max(media.top, rect.top, 0);
        const bottom = Math.min(media.bottom, rect.bottom, innerHeight);
        if (right - left < 8 || bottom - top < 8) continue;
        return {
          x: (left + right) / 2,
          y: (top + bottom) / 2,
          filter: filter.dataset.filter,
          restingBackground: getComputedStyle(filter).backgroundColor,
          activeBackground: getComputedStyle(active).backgroundColor
        };
      }
      return null;
    });
    expect(hit).not.toBeNull();
    expect(hit.restingBackground).not.toBe(hit.activeBackground);

    await page.mouse.click(hit.x, hit.y);
    await expect(overlay).toHaveCount(0, { timeout: 1300 });
    await expect(page.locator("html")).toHaveClass(/modal-hover-guard/);
    const guarded = await page.evaluate(({ x, y, filter: filterName }) => {
      const filter = document.querySelector(`.filter[data-filter="${CSS.escape(filterName)}"]`);
      return {
        isPointerTarget: document.elementFromPoint(x, y)?.closest(".filter") === filter,
        background: filter ? getComputedStyle(filter).backgroundColor : ""
      };
    }, hit);
    expect(guarded.isPointerTarget).toBe(true);
    expect(guarded.background).toBe(hit.restingBackground);

    await page.mouse.move(hit.x + 1, hit.y);
    await expect(page.locator("html")).not.toHaveClass(/modal-hover-guard/);
    await expect.poll(() => page.evaluate(filterName => {
      const filter = document.querySelector(`.filter[data-filter="${CSS.escape(filterName)}"]`);
      return filter ? getComputedStyle(filter).backgroundColor : "";
    }, hit.filter)).toBe(hit.activeBackground);
  }
});

test("las fotos ampliadas de Fonkies y Fomb también se muestran completas en escritorio", async ({ page }) => {
  test.setTimeout(60_000);
  await stubNonessentialImages(page, [
    "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
    "assets/fomb-pistachio-fontana-pro.jpg"
  ]);
  await installExpandedFlavorLayoutCatalog(page);
  await page.setViewportSize({ width: 1366, height: 900 });
  await openPreview(page);

  for (const item of [
    { filter: "Fonkies · Galletas", card: ".fonkie-gallery-card" },
    { filter: "Fomb · Bombones", card: ".builder-gallery-card" }
  ]) {
    await page.getByRole("button", { name: item.filter }).click();
    const source = page.locator(item.card).first();
    await expect(source).toHaveAttribute("role", "button", { timeout: 30_000 });
    await expect(source).toBeVisible();
    await source.click();
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible();
    await page.waitForTimeout(920);
    await expect(overlay.locator(".builder-flavor-expanded-media img")).toHaveCSS("object-fit", "contain");
    const desktopMediaRatio = await overlay.locator(".builder-flavor-expanded-media").evaluate(element => {
      return element.clientWidth / element.clientHeight;
    });
    expect(desktopMediaRatio).toBeGreaterThan(.98);
    expect(desktopMediaRatio).toBeLessThan(1.02);
    await expect(overlay.locator(".builder-flavor-expanded-details h3")).not.toBeEmpty();
    await expect(overlay.locator(".builder-flavor-quantity")).toBeVisible();
    await expect(overlay.locator(".builder-flavor-done")).toBeVisible();
    await expectExpandedFlavorLayoutFits(overlay);
    await overlay.locator(".builder-flavor-expanded-media").click();
    await expect(overlay).toHaveCount(0, { timeout: 1300 });
  }
});

test("el panel ampliado de todos los sabores queda fijo y completo en pantallas relevantes", async ({ page }) => {
  test.setTimeout(180_000);
  await stubNonessentialImages(page);
  const layoutState = createExpandedFlavorLayoutState();
  await installExpandedFlavorLayoutCatalog(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const viewportCase of [
    { width: 430, height: 932, layout: "stacked" },
    { width: 390, height: 740, layout: "stacked" },
    { width: 375, height: 667, layout: "stacked" },
    { width: 320, height: 568, layout: "stacked" },
    { width: 640, height: 844, layout: "stacked" },
    // The first pixel after the mobile breakpoint used to fall back to a
    // shorter, internally scrollable details row.
    { width: 641, height: 844, layout: "stacked" },
    // Short landscape phones and short desktop windows need the lateral
    // composition so neither the copy nor the 44 px controls are clipped.
    { width: 568, height: 320, layout: "lateral" },
    { width: 640, height: 360, layout: "lateral" },
    { width: 641, height: 360, layout: "lateral" },
    { width: 667, height: 375, layout: "lateral" },
    { width: 844, height: 390, layout: "lateral" },
    { width: 768, height: 600, layout: "lateral" },
    { width: 1024, height: 600, layout: "lateral" },
    { width: 1366, height: 650, layout: "lateral" }
  ]) {
    const { layout: expectedLayout, ...viewport } = viewportCase;
    await page.setViewportSize(viewport);
    await openPreview(page);
    await page.evaluate(() => document.fonts?.ready);

    for (const builderCase of [
      {
        filter: "Fonkies · Galletas",
        card: ".fonkie-gallery-card",
        names: layoutState.builders.fonkies.flavors.map(flavor => flavor.name)
      },
      {
        filter: "Fomb · Bombones",
        card: ".builder-gallery-card",
        names: layoutState.builders.fomb.flavors.map(flavor => flavor.name)
      }
    ]) {
      await page.getByRole("button", { name: builderCase.filter }).click();
      const cards = page.locator(builderCase.card);
      await expect(cards).toHaveCount(builderCase.names.length);
      await expect(cards.first()).toHaveAttribute("role", "button", { timeout: 30_000 });
      await cards.first().evaluate(element => element.click());
      const overlay = page.locator(".builder-flavor-flip-card");
      const details = overlay.locator(".builder-flavor-expanded-details");
      const swipeCue = overlay.locator(".builder-flavor-swipe-cue");
      await expect(overlay).toBeVisible();

      for (let index = 0; index < builderCase.names.length; index += 1) {
        await expect(overlay.locator("h3")).toHaveText(builderCase.names[index]);
        await expectExpandedFlavorLayoutFits(overlay, {
          fixed: true,
          layout: expectedLayout
        });
        const forcedScroll = await details.evaluate(element => {
          element.scrollTo({ left: 50, top: 50, behavior: "instant" });
          return { left: element.scrollLeft, top: element.scrollTop };
        });
        expect(forcedScroll).toEqual({ left: 0, top: 0 });
        const actionHeights = await overlay.locator(".builder-flavor-expanded-actions button").evaluateAll(buttons => (
          buttons.map(button => button.getBoundingClientRect().height)
        ));
        expect(actionHeights.every(height => height >= 44)).toBe(true);
        if (index < builderCase.names.length - 1) await swipeCue.press("ArrowRight");
      }

      const detailsBox = await details.boundingBox();
      expect(detailsBox).not.toBeNull();
      const documentScrollBeforeWheel = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
      await page.mouse.move(detailsBox.x + (detailsBox.width / 2), detailsBox.y + (detailsBox.height / 2));
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(30);
      await expect.poll(() => details.evaluate(element => element.scrollTop)).toBe(0);
      expect(await page.evaluate(() => ({ x: scrollX, y: scrollY }))).toEqual(documentScrollBeforeWheel);
      await overlay.locator(".builder-flavor-done").click();
      await expect(overlay).toHaveCount(0);
    }
  }
});

test("el panel fijo tolera texto ampliado en un móvil de 320 por 568", async ({ page }) => {
  await installExpandedFlavorLayoutCatalog(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPreview(page);
  await page.evaluate(() => document.fonts?.ready);
  await page.locator("html").evaluate(element => { element.style.fontSize = "18px"; });

  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await page.locator(".fonkie-gallery-card").first().evaluate(element => element.click());
  let overlay = page.locator(".builder-flavor-flip-card");
  for (let index = 0; index < 2; index += 1) {
    await overlay.locator(".builder-flavor-swipe-cue").press("ArrowRight");
  }
  await expect(overlay.locator("h3")).toHaveText("Pistacho con Chocolate Blanco");
  await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "stacked" });
  for (let index = 0; index < 2; index += 1) {
    await overlay.locator(".builder-flavor-swipe-cue").press("ArrowRight");
  }
  await expect(overlay.locator("h3")).toHaveText("Nutella Fit");
  await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "stacked" });

  const details = overlay.locator(".builder-flavor-expanded-details");
  const done = overlay.locator(".builder-flavor-done");
  await done.focus();
  await page.keyboard.press("Tab");
  await expect(overlay.locator(".builder-flavor-expanded-media")).toBeFocused();
  await expect.poll(() => details.evaluate(element => element.scrollTop)).toBe(0);
  await page.keyboard.press("Shift+Tab");
  await expect(done).toBeFocused();
  await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "stacked" });
  await overlay.locator(".builder-flavor-done").click();
  await expect(overlay).toHaveCount(0);

  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await page.locator(".builder-gallery-card").first().evaluate(element => element.click());
  overlay = page.locator(".builder-flavor-flip-card");
  await overlay.locator(".builder-flavor-swipe-cue").press("ArrowRight");
  await expect(overlay.locator("h3")).toHaveText("Dubai");
  await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "stacked" });
  await overlay.locator(".builder-flavor-done").click();
  await expect(overlay).toHaveCount(0);
});

test("el panel abierto se recompone al rotar entre retrato y paisaje", async ({ page }) => {
  await installExpandedFlavorLayoutCatalog(page);
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const builderCase of [
    {
      filter: "Fonkies · Galletas",
      card: ".fonkie-gallery-card",
      targetName: "Pistacho con Chocolate Blanco",
      steps: 2
    },
    {
      filter: "Fomb · Bombones",
      card: ".builder-gallery-card",
      targetName: "Dubai",
      steps: 1
    }
  ]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPreview(page);
    await page.evaluate(() => document.fonts?.ready);
    await page.getByRole("button", { name: builderCase.filter }).click();
    await page.locator(builderCase.card).first().evaluate(element => element.click());

    const overlay = page.locator(".builder-flavor-flip-card");
    const swipeCue = overlay.locator(".builder-flavor-swipe-cue");
    await expect(overlay).toBeVisible();
    for (let index = 0; index < builderCase.steps; index += 1) {
      await swipeCue.press("ArrowRight");
    }
    await expect(overlay.locator("h3")).toHaveText(builderCase.targetName);
    await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "stacked" });

    await page.setViewportSize({ width: 844, height: 390 });
    await waitForExpandedFlavorLayout(overlay, "lateral");
    await expect(overlay).toHaveCount(1);
    await expect(overlay.locator("h3")).toHaveText(builderCase.targetName);
    await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "lateral" });

    await page.setViewportSize({ width: 390, height: 844 });
    await waitForExpandedFlavorLayout(overlay, "stacked");
    await expect(overlay).toHaveCount(1);
    await expect(overlay.locator("h3")).toHaveText(builderCase.targetName);
    await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "stacked" });

    await overlay.locator(".builder-flavor-done").click();
    await expect(overlay).toHaveCount(0);
  }
});

test("la galería compacta conserva la Fonkie navegada después de rotar y cerrar", async ({ page }) => {
  await installExpandedFlavorLayoutCatalog(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.evaluate(() => document.fonts?.ready);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();

  const track = page.locator(".fonkie-gallery-track");
  const cards = track.locator(":scope > .fonkie-gallery-card");
  const names = await cards.evaluateAll(elements => elements.map(element => element.dataset.flavor));
  const targetIndex = 2;
  const targetName = names[targetIndex];
  expect(targetName).toBeTruthy();
  await expect(track).toHaveAttribute("data-gallery-index", "0");

  await cards.first().evaluate(element => element.click());
  const overlay = page.locator(".builder-flavor-flip-card");
  const swipeCue = overlay.locator(".builder-flavor-swipe-cue");
  await expect(overlay).toBeVisible();

  for (let index = 1; index <= targetIndex; index += 1) {
    await swipeCue.press("ArrowRight");
    await expect(overlay).toHaveAttribute("data-flavor", names[index]);
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/);
  }

  for (const viewportCase of [
    { width: 844, height: 390, layout: "lateral" },
    { width: 390, height: 844, layout: "stacked" },
    { width: 844, height: 390, layout: "lateral" },
    { width: 390, height: 844, layout: "stacked" }
  ]) {
    const { layout, ...viewport } = viewportCase;
    await page.setViewportSize(viewport);
    await waitForExpandedFlavorLayout(overlay, layout);
    await expect(overlay).toHaveAttribute("data-flavor", targetName);
  }

  await overlay.locator(".builder-flavor-done").click();
  await expect(overlay).toHaveCount(0);
  await expect(track).toHaveAttribute("data-gallery-state", "idle");
  await expect(track).toHaveAttribute("data-gallery-index", String(targetIndex));
  await expect(cards.nth(targetIndex)).toHaveAttribute("aria-current", "true");
  await expect(track.locator(':scope > .fonkie-gallery-card[aria-current="true"]')).toHaveCount(1);

  const compactState = await track.evaluate((element, expectedIndex) => {
    const compactCards = [...element.querySelectorAll(":scope > .fonkie-gallery-card")];
    const current = compactCards[expectedIndex];
    const trackBox = element.getBoundingClientRect();
    const cardBox = current?.getBoundingClientRect();
    return {
      currentIndex: compactCards.findIndex(card => card.getAttribute("aria-current") === "true"),
      centerDistance: cardBox
        ? Math.abs((cardBox.left + (cardBox.width / 2)) - (trackBox.left + (trackBox.width / 2)))
        : Number.POSITIVE_INFINITY
    };
  }, targetIndex);
  expect(compactState.currentIndex).toBe(targetIndex);
  expect(compactState.centerDistance).toBeLessThanOrEqual(1);
});

test("el cierre de una Fonkie fría revela la imagen clonada antes de terminar el giro", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let releaseTarget;
  let targetRequestedAt = 0;
  const targetGate = new Promise(resolve => { releaseTarget = resolve; });
  const targetImageRoute = "**/assets/fonkie-nutella-fit-fontana-pro.jpg";
  await page.route(targetImageRoute, async route => {
    targetRequestedAt ||= Date.now();
    await targetGate;
    await route.continue();
  });

  try {
    await openPreview(page);
    await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
    const track = page.locator(".fonkie-gallery-track");
    const cards = track.locator(":scope > .fonkie-gallery-card");
    await cards.first().evaluate(element => element.click());

    const overlay = page.locator(".builder-flavor-flip-card");
    const cue = overlay.locator(".builder-flavor-swipe-cue");
    await expect(cue).toBeVisible({ timeout: 1800 });
    for (const name of [
      "Chispa de Chocolate Blanco",
      "Pistacho con Chocolate Blanco",
      "Triple Chocolate Fudge"
    ]) {
      await cue.press("ArrowRight");
      await expect(overlay).toHaveAttribute("data-flavor", name);
      await expect(overlay).not.toHaveClass(/builder-flavor-switching/);
    }
    await expect.poll(() => targetRequestedAt).toBeGreaterThan(0);

    await cue.press("ArrowRight");
    await expect(overlay).toHaveAttribute("data-flavor", "Nutella Fit");
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/);
    const expandedImage = overlay.locator(".builder-flavor-expanded-media img");
    await expect(expandedImage).toHaveClass(/catalog-image-pending/);
    expect(Date.now() - targetRequestedAt).toBeGreaterThan(180);

    await overlay.locator(".builder-flavor-done").click();
    await expect(overlay).toHaveClass(/builder-flavor-flip-closing/);
    const closingFront = overlay.locator(".builder-flavor-flip-front");
    const closingImage = closingFront.locator("img");
    await expect(closingFront.locator('[data-flavor="Nutella Fit"]')).toHaveCount(1);
    await expect(closingImage).toHaveClass(/catalog-image-pending/);
    await page.waitForTimeout(120);
    releaseTarget();

    await expect.poll(() => closingFront.evaluate(face => {
      const image = face.querySelector("img");
      return {
        visible: getComputedStyle(face).visibility,
        ready: Boolean(image?.complete && image.naturalWidth > 0 && image.currentSrc),
        pending: Boolean(image?.classList.contains("catalog-image-pending")),
        opacity: image ? getComputedStyle(image).opacity : "0"
      };
    }), { timeout: 700, intervals: [25] }).toEqual({
      visible: "visible",
      ready: true,
      pending: false,
      opacity: "1"
    });

    await expect(overlay).toHaveCount(0, { timeout: 1400 });
    await expect(track).toHaveAttribute("data-gallery-index", "4");
    await expect(cards.nth(4)).toHaveAttribute("aria-current", "true");
    await expect(cards.nth(4)).toBeFocused();
    await expect(cards.nth(4).locator("img")).not.toHaveClass(/catalog-image-pending/);
    await expect(cards.nth(4).locator("img")).toHaveCSS("opacity", "1");
  } finally {
    releaseTarget?.();
    await page.unroute(targetImageRoute);
  }
});

test("un cambio de orientación durante la apertura conserva el foco dentro del diálogo", async ({ page }) => {
  await installExpandedFlavorLayoutCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.evaluate(() => document.fonts?.ready);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await page.locator(".fonkie-gallery-card").first().evaluate(element => element.click());

  const overlay = page.locator(".builder-flavor-flip-card");
  await expect(overlay).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await waitForExpandedFlavorLayout(overlay, "lateral");
  await expect.poll(() => overlay.evaluate(element => element.contains(document.activeElement))).toBe(true);
  await expectExpandedFlavorLayoutFits(overlay, { fixed: true, layout: "lateral" });

  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
});

test("la vista ampliada navega sabores con swipe, flip, teclado e inventario correcto", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await stubNonessentialImages(page);
  await installExpandedFlavorLayoutCatalog(page);
  await openPreview(page);

  for (const item of [
    { filter: "Fonkies · Galletas", track: ".fonkie-gallery-track", card: ".fonkie-gallery-card", row: ".fonkie-flavor" },
    { filter: "Fomb · Bombones", track: ".builder-gallery-track", card: ".builder-gallery-card", row: ".fomb-flavor" }
  ]) {
    await page.getByRole("button", { name: item.filter }).click();
    const cards = page.locator(item.card);
    await expect(cards.first()).toHaveAttribute("role", "button", { timeout: 30_000 });
    const names = await cards.evaluateAll(elements => elements.map(element => element.dataset.flavor
      || element.querySelector("span")?.textContent?.replace(/\s·\sPre-Order\s*$/i, "").trim()));
    expect(names.length).toBeGreaterThan(2);
    const rowOutputs = page.locator(`${item.row} output`);
    const seedFirstPlus = page.locator(`${item.row}`).nth(0).locator('[data-delta="1"]');
    const seedSecondPlus = page.locator(`${item.row}`).nth(1).locator('[data-delta="1"]');
    await expect(seedFirstPlus).toBeEnabled({ timeout: 30_000 });
    await expect(seedSecondPlus).toBeEnabled({ timeout: 30_000 });
    await seedFirstPlus.evaluate(button => button.click());
    await expect(rowOutputs.nth(0)).toHaveText("1");
    for (const expected of ["1", "2"]) {
      await seedSecondPlus.evaluate(button => button.click());
      await expect(rowOutputs.nth(1)).toHaveText(expected);
    }
    const source = cards.first();
    await source.scrollIntoViewIfNeeded();
    const baseline = await page.evaluate(() => ({ y: scrollY }));
    await source.click();
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible();

    const swipeCue = overlay.locator(".builder-flavor-swipe-cue");
    await expect(swipeCue).toBeVisible();
    await expect(overlay.locator(".builder-flavor-nav")).toHaveCount(0);
    await expect(swipeCue).toHaveAttribute("role", "slider");
    await expect(swipeCue).toHaveAttribute("aria-valuemin", "1");
    await expect(swipeCue).toHaveAttribute("aria-valuemax", String(names.length));
    await expect(swipeCue).toHaveAttribute("aria-valuenow", "1");
    await expect(swipeCue).not.toHaveClass(/builder-flavor-swipe-cue--used/);
    await expect(swipeCue.locator(".builder-flavor-swipe-word")).toHaveText("Desliza");
    await expect(overlay).toHaveAttribute("aria-describedby", "builder-flavor-swipe-instructions");
    await expect(overlay.locator("#builder-flavor-swipe-instructions")).toContainText("Desliza horizontalmente");
    const expandedQuantity = overlay.locator(".builder-flavor-quantity-output");
    await expect(expandedQuantity).toHaveText("1");
    await expect(overlay.locator(".builder-flavor-quantity")).toHaveAttribute("aria-label", `Cantidad de ${names[0]} para tu caja`);
    const initialBox = await overlay.boundingBox();
    const cueLayout = await overlay.evaluate(element => {
      const media = element.querySelector(".builder-flavor-expanded-media").getBoundingClientRect();
      const details = element.querySelector(".builder-flavor-expanded-details").getBoundingClientRect();
      const cue = element.querySelector(".builder-flavor-swipe-cue");
      const hitbox = cue.getBoundingClientRect();
      const dock = cue.querySelector(".builder-flavor-swipe-dock").getBoundingClientRect();
      return {
        media,
        details,
        width: hitbox.width,
        height: hitbox.height,
        dockWidth: dock.width,
        dockHeight: dock.height,
        cueInsideMedia: hitbox.top >= media.top - 1 && hitbox.bottom <= media.bottom + 1,
        dockInsideMedia: dock.top >= media.top - 1 && dock.bottom <= media.bottom + 1,
        cueBeforeDetails: hitbox.bottom <= details.top + 1,
        dockBeforeDetails: dock.bottom <= details.top + 1,
        centered: Math.abs((hitbox.left + hitbox.width / 2) - (media.left + media.width / 2)),
        pointerEvents: getComputedStyle(cue).pointerEvents,
        background: getComputedStyle(cue.querySelector(".builder-flavor-swipe-dock")).backgroundColor,
        borderColor: getComputedStyle(cue.querySelector(".builder-flavor-swipe-dock")).borderColor,
        accentColor: getComputedStyle(cue.querySelector(".builder-flavor-swipe-glider")).backgroundColor
      };
    });
    expect(cueLayout.width).toBeGreaterThanOrEqual(157.5);
    expect(cueLayout.width).toBeLessThanOrEqual(158.5);
    expect(cueLayout.height).toBeGreaterThanOrEqual(43.5);
    expect(cueLayout.height).toBeLessThanOrEqual(44.5);
    expect(cueLayout.dockWidth).toBeGreaterThanOrEqual(157.5);
    expect(cueLayout.dockWidth).toBeLessThanOrEqual(158.5);
    expect(cueLayout.dockHeight).toBeGreaterThanOrEqual(33.5);
    expect(cueLayout.dockHeight).toBeLessThanOrEqual(34.5);
    expect(cueLayout.cueInsideMedia).toBe(true);
    expect(cueLayout.dockInsideMedia).toBe(true);
    expect(cueLayout.cueBeforeDetails).toBe(true);
    expect(cueLayout.dockBeforeDetails).toBe(true);
    expect(cueLayout.centered).toBeLessThanOrEqual(.5);
    expect(cueLayout.pointerEvents).toBe("auto");
    expect(cueLayout.background).toBe("rgba(79, 22, 81, 0.94)");
    expect(cueLayout.borderColor).toBe("rgba(184, 205, 105, 0.72)");
    expect(cueLayout.accentColor).toBe("rgb(184, 205, 105)");

    await swipeExpandedFlavor(page, "left", ".builder-flavor-swipe-cue");
    await expect(swipeCue).toHaveAttribute("aria-busy", "true");
    const switchingFace = overlay.locator(".builder-flavor-flip-back");
    await expect.poll(() => switchingFace.evaluate(element => element.getAnimations()
      .filter(animation => animation.effect?.target === element)
      .some(animation => {
        const keyframes = animation.effect.getKeyframes();
        return keyframes.some(frame => Number.parseFloat(frame.opacity) === 0
          && /rotateY\([+-]?89\.8deg\)/.test(frame.transform || ""));
      }))).toBe(true);
    await expect(overlay.locator("h3")).toHaveText(names[1], { timeout: 900 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
    await expect(swipeCue).toHaveAttribute("aria-busy", "false");
    await expect(swipeCue).toHaveAttribute("aria-disabled", "false");
    await expect(swipeCue).toHaveClass(/builder-flavor-swipe-cue--used/);
    await expect(swipeCue.locator(".builder-flavor-swipe-counter")).toHaveText(`2 / ${names.length}`);
    await expect(swipeCue).toHaveAttribute("aria-valuenow", "2");
    await expect(swipeCue).toHaveAttribute("aria-valuetext", `${names[1]}, sabor 2 de ${names.length}`);
    await expect(expandedQuantity).toHaveText("2");
    await expect(overlay.getByRole("button", { name: `Restar ${names[1]}` })).toBeVisible();
    await expect(overlay.getByRole("button", { name: `Sumar ${names[1]}` })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(overlay.locator("h3")).toHaveText(names[0], { timeout: 900 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
    await expect(swipeCue.locator(".builder-flavor-swipe-counter")).toHaveText(`1 / ${names.length}`);
    await expect(expandedQuantity).toHaveText("1");

    const cueHitbox = await swipeCue.boundingBox();
    await page.mouse.move(cueHitbox.x + (cueHitbox.width / 2), cueHitbox.y + (cueHitbox.height / 2));
    await page.mouse.down();
    await page.mouse.move(
      cueLayout.media.left + (cueLayout.media.width * .3),
      cueHitbox.y + (cueHitbox.height / 2),
      { steps: 6 }
    );
    await page.mouse.up();
    await expect.poll(() => overlay.locator(".builder-flavor-flip-back").evaluate(element => element.getAnimations()
      .filter(animation => animation.playState === "running" && animation.effect?.target === element)
      .length)).toBeGreaterThan(0);
    await expect(overlay.locator("h3")).toHaveText(names[1], { timeout: 900 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
    await expect(overlay).toHaveAttribute("data-flavor", names[1]);
    await expect(expandedQuantity).toHaveText("2");
    await expect(overlay).toHaveCount(1);
    await expectModalPageLocked(page, baseline.y);
    const nextBox = await overlay.boundingBox();
    expect(Math.abs(nextBox.x - initialBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(nextBox.y - initialBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(nextBox.width - initialBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(nextBox.height - initialBox.height)).toBeLessThanOrEqual(1);
    await expect(overlay.locator(".builder-flavor-expanded-media img")).toHaveCSS("object-fit", "contain");

    await swipeExpandedFlavor(page, "right");
    await expect(overlay.locator("h3")).toHaveText(names[0], { timeout: 900 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
    await expect(expandedQuantity).toHaveText("1");
    await swipeExpandedFlavor(page, "right");
    await expect(overlay.locator("h3")).toHaveText(names.at(-1), { timeout: 900 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
    await expect(expandedQuantity).toHaveText("0");

    const firstOutput = page.locator(`${item.row} output`).first();
    const lastOutput = page.locator(`${item.row} output`).last();
    const firstBefore = await firstOutput.textContent();
    const lastBefore = Number(await lastOutput.textContent());
    await overlay.getByRole("button", { name: `Sumar ${names.at(-1)}` }).click();
    await expect(overlay).toHaveCount(1);
    await expect(expandedQuantity).toHaveText(String(lastBefore + 1));
    await expect(firstOutput).toHaveText(firstBefore);
    await expect(lastOutput).toHaveText(String(lastBefore + 1));
    const targetIndex = names.length - 1;
    await overlay.locator(".builder-flavor-done").click();
    await expect(overlay).toHaveClass(/builder-flavor-flip-closing/);
    await expect(overlay.locator(".builder-flavor-flip-front > [data-flavor]")).toHaveAttribute(
      "data-flavor",
      names[targetIndex]
    );
    const closingFrontVisual = await overlay.locator(".builder-flavor-flip-front > [data-flavor]").evaluate(element => {
      const image = element.querySelector("img");
      return {
        inlineVisibility: element.style.visibility,
        imageComplete: image?.complete,
        imageWidth: image?.naturalWidth,
        imageSource: image?.currentSrc,
        imagePending: image?.classList.contains("catalog-image-pending"),
        imageOpacity: image ? getComputedStyle(image).opacity : "0"
      };
    });
    expect(closingFrontVisual.inlineVisibility).toBe("");
    expect(closingFrontVisual.imageComplete).toBe(true);
    expect(closingFrontVisual.imageWidth).toBeGreaterThan(0);
    expect(closingFrontVisual.imageSource).toBeTruthy();
    expect(closingFrontVisual.imagePending).toBe(false);
    expect(closingFrontVisual.imageOpacity).toBe("1");
    await expect(overlay).toHaveCount(0, { timeout: 1300 });
    const compactTrack = page.locator(item.track);
    await expect(compactTrack).toHaveAttribute("data-gallery-index", String(targetIndex));
    await expect(cards.nth(targetIndex)).toHaveAttribute("aria-current", "true");
    await expect(cards.nth(targetIndex)).toBeFocused();
    await expect(cards.nth(targetIndex).locator("img")).not.toHaveClass(/catalog-image-pending/);
    await expect(cards.nth(targetIndex).locator("img")).toHaveCSS("opacity", "1");
    await expect.poll(() => cards.nth(targetIndex).locator("img").evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator(`${item.card}[aria-expanded="true"]`)).toHaveCount(0);
    const restored = await page.evaluate(() => ({ y: scrollY }));
    expect(Math.abs(restored.y - baseline.y)).toBeLessThanOrEqual(1);
  }

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const desktopTrack = page.locator(".fonkie-gallery-track");
  await desktopTrack.evaluate(element => element._fontanaGalleryLoop?.setCurrent(0));
  await expect(desktopTrack).toHaveAttribute("data-gallery-index", "0");
  const desktopSource = page.locator(".fonkie-gallery-card").first();
  await desktopSource.click();
  const desktopOverlay = page.locator(".builder-flavor-flip-card");
  await page.waitForTimeout(920);
  const desktopNames = await page.locator(".fonkie-gallery-track > .fonkie-gallery-card").evaluateAll(elements => elements.map(element => element.dataset.flavor
    || element.querySelector("span")?.textContent?.replace(/\s·\sPre-Order\s*$/i, "").trim()));
  const desktopMedia = desktopOverlay.locator(".builder-flavor-expanded-media");
  const desktopSwipeCue = desktopOverlay.locator(".builder-flavor-swipe-cue");
  await expect(desktopSwipeCue).toBeVisible();
  await expect(desktopOverlay.locator(".builder-flavor-nav")).toHaveCount(0);
  await expect(desktopOverlay).toHaveAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
  await expect(desktopSwipeCue).toHaveAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowUp ArrowDown Home End");
  const desktopCueLayout = await desktopSwipeCue.evaluate(element => {
    const hitbox = element.getBoundingClientRect();
    const dock = element.querySelector(".builder-flavor-swipe-dock").getBoundingClientRect();
    return { width: hitbox.width, height: hitbox.height, dockWidth: dock.width, dockHeight: dock.height };
  });
  expect(desktopCueLayout.width).toBeGreaterThanOrEqual(163.5);
  expect(desktopCueLayout.width).toBeLessThanOrEqual(164.5);
  expect(desktopCueLayout.height).toBeGreaterThanOrEqual(47.5);
  expect(desktopCueLayout.height).toBeLessThanOrEqual(48.5);
  expect(desktopCueLayout.dockWidth).toBeGreaterThanOrEqual(163.5);
  expect(desktopCueLayout.dockHeight).toBeGreaterThanOrEqual(33.5);
  expect(desktopCueLayout.dockHeight).toBeLessThanOrEqual(34.5);
  await page.keyboard.press("ArrowRight");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[1], { timeout: 900 });
  await desktopOverlay.locator(".builder-flavor-done").focus();
  await page.keyboard.press("ArrowDown");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[1]);
  await page.keyboard.press("ArrowLeft");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[0], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await expect(desktopSwipeCue).toHaveClass(/builder-flavor-swipe-cue--used/);
  await expect(desktopSwipeCue.locator(".builder-flavor-swipe-counter")).toHaveText(`1 / ${desktopNames.length}`);
  await desktopSwipeCue.focus();
  await desktopSwipeCue.press("End");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[desktopNames.length - 1], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await desktopSwipeCue.press("Home");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[0], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await desktopSwipeCue.press("ArrowUp");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[1], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await desktopSwipeCue.press("ArrowDown");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[0], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await desktopSwipeCue.press("ArrowLeft");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[desktopNames.length - 1], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await expect(desktopSwipeCue).toBeFocused();
  await desktopSwipeCue.press("ArrowRight");
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[0], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await expect(desktopSwipeCue).toBeFocused();
  const mediaBox = await desktopMedia.boundingBox();
  await page.mouse.move(mediaBox.x + (mediaBox.width * .82), mediaBox.y + (mediaBox.height * .5));
  await page.mouse.down();
  await page.mouse.move(mediaBox.x + (mediaBox.width * .18), mediaBox.y + (mediaBox.height * .5), { steps: 6 });
  await page.mouse.up();
  await expect(desktopOverlay.locator("h3")).toHaveText(desktopNames[1], { timeout: 900 });
  await expect(desktopOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 900 });
  await expect(desktopOverlay).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(desktopOverlay).toHaveCount(0, { timeout: 1300 });
});

test("las Fonkies y Fomb ampliadas aceptan trackpad horizontal y Shift más rueda", async ({ page }) => {
  test.setTimeout(180_000);
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubNonessentialImages(page);
  await installExpandedFlavorLayoutCatalog(page);
  await openPreview(page);

  const dispatchWheelBurst = async (overlay, samples, gap = 0) => overlay.evaluate(async (element, input) => {
    const results = [];
    for (const sample of input.samples) {
      const event = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: sample.deltaX || 0,
        deltaY: sample.deltaY || 0,
        deltaMode: sample.deltaMode ?? WheelEvent.DOM_DELTA_PIXEL,
        shiftKey: Boolean(sample.shiftKey),
        ctrlKey: Boolean(sample.ctrlKey)
      });
      const dispatched = element.dispatchEvent(event);
      results.push({ defaultPrevented: event.defaultPrevented, dispatched });
      const waitAfter = sample.waitAfter ?? input.gap;
      if (waitAfter) await new Promise(resolve => setTimeout(resolve, waitAfter));
    }
    return results;
  }, { samples, gap });
  const rapidWheelSamples = [52, 56, 60, 64, 68, 72].flatMap((peak, index, peaks) => [
    { deltaX: peak, waitAfter: 8 },
    { deltaX: 28, waitAfter: index === peaks.length - 1 ? 0 : 64 }
  ]);
  const rapidStepCount = rapidWheelSamples.length / 2;

  for (const item of [
    { filter: "Fonkies · Galletas", card: ".fonkie-gallery-card" },
    { filter: "Fomb · Bombones", card: ".builder-gallery-card" }
  ]) {
    await page.getByRole("button", { name: item.filter }).click();
    const cards = page.locator(item.card);
    await expect(cards.first()).toHaveAttribute("role", "button", { timeout: 60_000 });
    const names = await cards.evaluateAll(elements => elements.map(element => element.dataset.flavor
      || element.querySelector("span")?.textContent?.replace(/\s·\sPre-Order\s*$/i, "").trim()));
    const source = cards.first();
    await source.scrollIntoViewIfNeeded();
    await source.click();

    const overlay = page.locator(".builder-flavor-flip-card");
    const heading = overlay.locator("h3");
    const media = overlay.locator(".builder-flavor-expanded-media");
    await expect(overlay).toBeVisible();
    await expect(heading).toHaveText(names[0]);

    const mediaBox = await media.boundingBox();
    await page.mouse.move(mediaBox.x + (mediaBox.width / 2), mediaBox.y + (mediaBox.height / 2));
    await page.mouse.wheel(72, 0);
    await expect(heading).toHaveText(names[1], { timeout: 1000 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 1000 });
    await page.waitForTimeout(120);

    const inertialBurst = await dispatchWheelBurst(overlay, [
      { deltaX: -60, waitAfter: 10 },
      { deltaX: -48, waitAfter: 10 },
      { deltaX: -36, waitAfter: 10 },
      { deltaX: -28, waitAfter: 10 },
      { deltaX: -20, waitAfter: 10 },
      { deltaX: -12, waitAfter: 10 },
      { deltaX: -8, waitAfter: 64 },
      { deltaX: -10, waitAfter: 10 },
      { deltaX: -4 }
    ]);
    expect(inertialBurst.every(result => result.defaultPrevented && !result.dispatched)).toBe(true);
    await expect(heading).toHaveText(names[0], { timeout: 1000 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 1000 });
    await page.waitForTimeout(120);

    const belowThreshold = await dispatchWheelBurst(overlay, [
      { deltaX: 8 },
      { deltaX: 8 },
      { deltaX: 8 }
    ], 12);
    expect(belowThreshold.every(result => result.defaultPrevented && !result.dispatched)).toBe(true);
    await page.waitForTimeout(120);
    await expect(heading).toHaveText(names[0]);

    const vertical = await dispatchWheelBurst(overlay, [{ deltaY: 80 }]);
    expect(vertical).toEqual([{ defaultPrevented: false, dispatched: true }]);
    const verticalDiagonal = await dispatchWheelBurst(overlay, [{ deltaX: 20, deltaY: 60 }]);
    expect(verticalDiagonal).toEqual([{ defaultPrevented: false, dispatched: true }]);
    const balancedDiagonal = await dispatchWheelBurst(overlay, [{ deltaX: 66, deltaY: 60 }]);
    expect(balancedDiagonal).toEqual([{ defaultPrevented: false, dispatched: true }]);
    const pinch = await dispatchWheelBurst(overlay, [{ deltaX: 80, ctrlKey: true }]);
    expect(pinch).toEqual([{ defaultPrevented: false, dispatched: true }]);
    await page.waitForTimeout(120);
    await expect(heading).toHaveText(names[0]);

    await page.keyboard.down("Shift");
    await page.mouse.wheel(0, 72);
    await page.keyboard.up("Shift");
    await expect(heading).toHaveText(names[1], { timeout: 1000 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 1000 });
    await page.waitForTimeout(120);

    const shiftedLineWheel = await dispatchWheelBurst(overlay, [{
      deltaY: -4,
      deltaMode: 1,
      shiftKey: true
    }]);
    expect(shiftedLineWheel).toEqual([{ defaultPrevented: true, dispatched: false }]);
    await expect(heading).toHaveText(names[0], { timeout: 1000 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 1000 });
    await expect(overlay.locator(".builder-flavor-swipe-cue")).toHaveAttribute("aria-valuenow", "1");
    await expect(overlay).toHaveCount(1);
    await page.waitForTimeout(120);

    const reversedImpulse = await dispatchWheelBurst(overlay, [
      { deltaX: 52, waitAfter: 8 },
      { deltaX: 28, waitAfter: 8 },
      ...Array.from({ length: 12 }, (_, index) => ({
        deltaX: -5,
        waitAfter: index === 11 ? 0 : 4
      }))
    ]);
    expect(reversedImpulse.every(result => result.defaultPrevented && !result.dispatched)).toBe(true);
    await expect(heading).toHaveText(names[0], { timeout: 1200 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 1200 });
    await page.waitForTimeout(120);

    const rapidImpulses = await dispatchWheelBurst(overlay, rapidWheelSamples);
    expect(rapidImpulses.every(result => result.defaultPrevented && !result.dispatched)).toBe(true);
    const rapidIndex = rapidStepCount % names.length;
    await expect(heading).toHaveText(names[rapidIndex], { timeout: 2200 });
    await expect(overlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 1800 });
    await expect(overlay.locator(".builder-flavor-swipe-cue")).toHaveAttribute(
      "aria-valuenow",
      String(rapidIndex + 1)
    );
    await page.waitForTimeout(260);
    await expect(heading).toHaveText(names[rapidIndex]);

    await page.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0, { timeout: 1000 });
  }

  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const item of [
    { filter: "Fonkies · Galletas", track: ".fonkie-gallery-track", card: ".fonkie-gallery-card" },
    { filter: "Fomb · Bombones", track: ".builder-gallery-track", card: ".builder-gallery-card" }
  ]) {
    await page.getByRole("button", { name: item.filter }).click();
    const animatedTrack = page.locator(item.track);
    await animatedTrack.evaluate(element => element._fontanaGalleryLoop?.setCurrent(0));
    await expect(animatedTrack).toHaveAttribute("data-gallery-index", "0");
    const cards = page.locator(item.card);
    const animatedSource = cards.first();
    const animatedNames = await cards.evaluateAll(elements => elements.map(element => element.dataset.flavor
      || element.querySelector("span")?.textContent?.replace(/\s·\sPre-Order\s*$/i, "").trim()));
    await animatedSource.scrollIntoViewIfNeeded();
    const baselineY = await page.evaluate(() => scrollY);
    await animatedSource.click();
    const animatedOverlay = page.locator(".builder-flavor-flip-card");
    const animatedHeading = animatedOverlay.locator("h3");
    await expect(animatedOverlay).toBeVisible();

    const openingWheel = await dispatchWheelBurst(animatedOverlay, [{ deltaX: 72 }]);
    expect(openingWheel).toEqual([{ defaultPrevented: true, dispatched: false }]);
    await expect(animatedOverlay.locator(".builder-flavor-swipe-cue")).toBeVisible({ timeout: 1200 });
    await expect(animatedHeading).toHaveText(animatedNames[0]);

    await dispatchWheelBurst(animatedOverlay, rapidWheelSamples);
    const rapidIndex = rapidStepCount % animatedNames.length;
    await expect(animatedHeading).toHaveText(animatedNames[rapidIndex], { timeout: 2800 });
    await expect(animatedOverlay).not.toHaveClass(/builder-flavor-switching/, { timeout: 2400 });
    await page.waitForTimeout(260);
    await expect(animatedHeading).toHaveText(animatedNames[rapidIndex]);

    // Start one fresh gesture and close immediately while its flavor flip is
    // active. A longer synthetic burst can outlive the 360 ms animation and
    // would no longer exercise the pending-close path deterministically.
    const closeTargetIndex = (rapidIndex - 1 + animatedNames.length) % animatedNames.length;
    const closeDuringSwitch = await animatedOverlay.evaluate(element => {
      const wheel = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: -72,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL
      });
      const dispatched = element.dispatchEvent(wheel);
      const switchingBeforeClose = element.classList.contains("builder-flavor-switching");
      element.querySelector(".builder-flavor-expanded-media")?.click();
      return {
        defaultPrevented: wheel.defaultPrevented,
        dispatched,
        switchingBeforeClose,
        switchingAfterClose: element.classList.contains("builder-flavor-switching"),
        closingAfterClose: element.classList.contains("builder-flavor-flip-closing")
      };
    });
    expect(closeDuringSwitch).toEqual({
      defaultPrevented: true,
      dispatched: false,
      switchingBeforeClose: true,
      switchingAfterClose: true,
      closingAfterClose: false
    });
    await expect(animatedOverlay).toHaveCount(0, { timeout: 2200 });
    await page.waitForTimeout(420);
    await expect(page.locator(".builder-flavor-flip-card")).toHaveCount(0);
    await expect(animatedSource).toHaveAttribute("aria-expanded", "false");
    await expect(animatedTrack).toHaveAttribute("data-gallery-index", String(closeTargetIndex));
    await expect(cards.nth(closeTargetIndex)).toHaveAttribute("aria-current", "true");
    await expect(cards.nth(closeTargetIndex)).toBeFocused();
    await expectModalPageUnlocked(page);
    expect(Math.abs((await page.evaluate(() => scrollY)) - baselineY)).toBeLessThanOrEqual(1);
  }
  expect(browserErrors).toEqual([]);
});

test("el cierre anticipado sigue el recorrido de la tarjeta sin dejar la página bloqueada", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);

  const product = page.locator('[data-product-id="pistacho-clasico"]');
  await expect(product).toHaveClass(/product-flip-ready/);
  await product.scrollIntoViewIfNeeded();
  const productBaseline = await page.evaluate(() => scrollY);
  await product.locator(".product-front .product-media").click();
  await expectModalPageLocked(page, productBaseline);
  await page.waitForTimeout(280);
  const productCloseStarted = Date.now();
  await page.keyboard.press("Escape");
  await expect(product).not.toHaveClass(/product-expanded/, { timeout: 700 });
  expect(Date.now() - productCloseStarted).toBeLessThan(700);
  await expectModalPageUnlocked(page);

  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const flavor = page.locator(".fonkie-gallery-card").first();
  await flavor.scrollIntoViewIfNeeded();
  const flavorBaseline = await page.evaluate(() => scrollY);
  await flavor.click();
  const overlay = page.locator(".builder-flavor-flip-card");
  await expect(overlay).toBeVisible();
  await expectModalPageLocked(page, flavorBaseline);
  await page.waitForTimeout(280);
  const flavorCloseStarted = Date.now();
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0, { timeout: 700 });
  expect(Date.now() - flavorCloseStarted).toBeLessThan(700);
  await expectModalPageUnlocked(page);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await flavor.evaluate(element => {
    element.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator(".builder-flavor-flip-card")).toHaveCount(0);
  await expect(page.locator(".builder-flavor-flip-backdrop")).not.toHaveClass(/visible/);
  await expectModalPageUnlocked(page);
});

test("cerrar una tarjeta restaura el mismo punto exacto de la página", async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    const card = page.locator('[data-product-id="pistacho-clasico"]');
    const media = card.locator(".product-front .product-media");
    await card.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    const topBefore = await card.evaluate(element => element.getBoundingClientRect().top);
    await media.click();
    await expectModalPageLocked(page, before.y);
    await page.waitForTimeout(920);
    await card.locator(".product-back .product-expanded-media").click();
    await expect(card).not.toHaveClass(/product-expanded/, { timeout: 1300 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const after = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    const topAfter = await card.evaluate(element => element.getBoundingClientRect().top);
    await page.waitForTimeout(360);
    const settledTop = await card.evaluate(element => element.getBoundingClientRect().top);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(topAfter - topBefore)).toBeLessThanOrEqual(2);
    expect(Math.abs(settledTop - topAfter)).toBeLessThanOrEqual(1);
    await expectModalPageUnlocked(page);
  }
});

test("cada producto móvil abre y cierra sin mover la página", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPreview(page);
  await expect(page.locator(".product.product-flip-ready").first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts?.ready);
  const ids = await page.locator(".product[data-product-id]").evaluateAll(cards => cards.map(card => card.dataset.productId));
  expect(ids.length).toBeGreaterThanOrEqual(17);

  for (const id of ids) {
    const card = page.locator(`.product[data-product-id="${id}"]`);
    await card.scrollIntoViewIfNeeded();
    await card.locator("img").first().evaluate(async image => {
      if (!image.complete) {
        await new Promise(resolve => {
          image.addEventListener("load", resolve, { once: true });
          image.addEventListener("error", resolve, { once: true });
        });
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const before = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    const topBefore = await card.evaluate(element => element.getBoundingClientRect().top);
    await card.locator(".product-front .product-media").evaluate(element => {
      element.focus({ preventScroll: true });
      element.click();
    });
    await expect(card).toHaveClass(/product-expanded/);
    await expectModalPageLocked(page, before.y);
    await card.locator(".product-back .product-expanded-media").evaluate(element => element.click());
    await expect(card).not.toHaveClass(/product-expanded/, { timeout: 1000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const after = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    const topAfter = await card.evaluate(element => element.getBoundingClientRect().top);
    expect(Math.abs(after.x - before.x), id).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - before.y), id).toBeLessThanOrEqual(1);
    expect(Math.abs(topAfter - topBefore), id).toBeLessThanOrEqual(2);
    await expectModalPageUnlocked(page);
  }
});

test("el cierre conserva la proporción de la imagen hasta el último fotograma", async ({ page }) => {
  test.setTimeout(60_000);
  await stubNonessentialImages(page, ["assets/pistacho-fontana-v4.webp"]);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    const card = page.locator('[data-product-id="pistacho-clasico"]');
    const compactMedia = card.locator(".product-front .product-media");
    await expect(card).toHaveClass(/product-flip-ready/, { timeout: 30_000 });
    await card.scrollIntoViewIfNeeded();
    const compactBox = await compactMedia.boundingBox();

    await compactMedia.click();
    await expect(card).toHaveClass(/product-flipped/);
    await page.waitForTimeout(920);
    await card.locator(".product-back .product-expanded-media").click();
    await expect(card).toHaveClass(/product-expanded-closing/);
    await seekPhysicalCardTurn(card, 1);

    const snapshot = card.locator(".product-front-snapshot");
    await expect(snapshot).toHaveCSS("flex", "0 0 auto");
    const closingBox = await snapshot.locator(".product-media").boundingBox();
    const compactRatio = compactBox.width / compactBox.height;
    const closingRatio = closingBox.width / closingBox.height;
    expect(Math.abs(closingRatio - compactRatio)).toBeLessThanOrEqual(0.005);
    expect(Math.abs(closingBox.width - compactBox.width)).toBeLessThanOrEqual(0.75);
    expect(Math.abs(closingBox.height - compactBox.height)).toBeLessThanOrEqual(0.75);

    await resumePhysicalCardTurn(card);
    await expect(card).not.toHaveClass(/product-expanded/, { timeout: 1200 });
    await expectModalPageUnlocked(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test("los dos tipos de tarjeta ampliada no pueden anidarse", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const product = page.locator('[data-product-id="pistacho-clasico"]');
  const flavor = page.locator(".fonkie-gallery-card").first();

  await product.scrollIntoViewIfNeeded();
  await product.locator(".product-front .product-media").click();
  await expect(product).toHaveClass(/product-expanded/);
  await flavor.evaluate(element => element.dispatchEvent(new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true
  })));
  await expect(page.locator(".builder-flavor-flip-card")).toHaveCount(0);
  await page.waitForTimeout(900);
  await product.locator(".product-back .product-expanded-media").press("Enter");
  await expect(product).not.toHaveClass(/product-expanded/, { timeout: 1300 });

  await flavor.scrollIntoViewIfNeeded();
  await flavor.click();
  await expect(page.locator(".builder-flavor-flip-card")).toBeVisible();
  await product.locator(".product-front .product-media").evaluate(element => element.dispatchEvent(new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true
  })));
  await expect(page.locator(".product-expanded")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".builder-flavor-flip-card")).toHaveCount(0, { timeout: 1300 });
  await expectModalPageUnlocked(page);
});

test("Fonkies y Fomb respetan movimiento reducido sin animaciones residuales", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPreview(page);

  for (const selector of [".fonkie-gallery-card", ".builder-gallery-card"]) {
    const cards = page.locator(selector);
    const names = await cards.evaluateAll(elements => elements.map(element => element.dataset.flavor
      || element.querySelector("span")?.textContent?.replace(/\s·\sPre-Order\s*$/i, "").trim()));
    const source = cards.first();
    await source.scrollIntoViewIfNeeded();
    await source.click();
    const overlay = page.locator(".builder-flavor-flip-card");
    await expect(overlay).toBeVisible();
    expect(await overlay.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    await expect(overlay.locator(".builder-flavor-flip-back")).toBeVisible();
    const swipeCue = overlay.locator(".builder-flavor-swipe-cue");
    await expect(swipeCue).toBeVisible();
    await swipeCue.focus();
    await swipeCue.press("ArrowRight");
    await expect(overlay.locator("h3")).toHaveText(names[1]);
    await expect(swipeCue).toBeFocused();
    await expect(swipeCue).toHaveClass(/builder-flavor-swipe-cue--used/);
    await expect(swipeCue.locator(".builder-flavor-swipe-counter")).toHaveText(`2 / ${names.length}`);
    expect(await overlay.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    await swipeExpandedFlavor(page, "right");
    await expect(overlay.locator("h3")).toHaveText(names[0]);
    expect(await overlay.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    const expandedQuantity = overlay.locator(".builder-flavor-quantity-output");
    const previousQuantity = Number(await expandedQuantity.textContent());
    await overlay.getByRole("button", { name: `Sumar ${names[0]}` }).click();
    await expect(expandedQuantity).toHaveText(String(previousQuantity + 1));
    expect(await overlay.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    await expect(overlay).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0);
  }
});

test("las tarjetas conservan altura y pie simétricos dentro de cada fila visual", async ({ page }) => {
  test.setTimeout(90_000);
  await stubNonessentialImages(page);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    await expect(page.locator("#products")).toHaveClass(/catalog-organized/, { timeout: 30_000 });
    await expect(page.locator(".catalog-group-grid .product").first()).toHaveClass(/product-flip-ready/, { timeout: 30_000 });
    await expect.poll(() => page.locator(".catalog-group-grid").evaluateAll(grids => grids.filter(grid => (
      grid.querySelectorAll(".product:not(.hidden)").length > 1
    )).length), { timeout: 15_000 }).toBeGreaterThan(2);
    const geometries = await page.locator(".catalog-group-grid").evaluateAll(grids => grids.flatMap(grid => {
      const cards = [...grid.querySelectorAll(".product:not(.hidden)")];
      const rows = [];
      cards.forEach(card => {
        const top = Math.round(card.getBoundingClientRect().top);
        const row = rows.find(candidate => Math.abs(candidate.top - top) <= 2);
        if (row) row.cards.push(card);
        else rows.push({ top, cards: [card] });
      });
      return rows.filter(row => row.cards.length > 1).map(row => row.cards.map(card => {
        const box = card.getBoundingClientRect();
        const footer = card.querySelector(".product-front .product-footer")?.getBoundingClientRect();
        return {
          height: Math.round(box.height),
          footerBottom: footer ? Math.round(box.bottom - footer.bottom) : null
        };
      }));
    }));
    expect(geometries.length).toBeGreaterThan(2);
    for (const geometry of geometries) {
      expect(Math.max(...geometry.map(item => item.height)) - Math.min(...geometry.map(item => item.height))).toBeLessThanOrEqual(1);
      const footerOffsets = geometry.map(item => item.footerBottom).filter(value => value !== null);
      expect(Math.max(...footerOffsets) - Math.min(...footerOffsets)).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test("abrir varios ingredientes conserva la tarjeta tocada y no salta a Historia", async ({ page }) => {
  const settleCardHeights = () => page.evaluate(() => new Promise(resolve => {
    let frames = 5;
    const advance = () => {
      frames -= 1;
      if (frames <= 0) resolve();
      else requestAnimationFrame(advance);
    };
    requestAnimationFrame(advance);
  }));

  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    await expect(page.locator(".product.product-flip-ready").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);

    const summaries = [
      page.locator('[data-id="pistacho"] .product-front .product-safety summary'),
      page.locator('[data-id="naranja"] .product-front .product-safety summary'),
      page.locator('[data-id="zanahoria"] .product-front .product-safety summary'),
      page.locator('[data-product-id="raviolis"] .product-front .product-safety summary')
    ];

    for (const summary of summaries) {
      await summary.evaluate(element => {
        const rect = element.getBoundingClientRect();
        window.scrollTo({
          left: 0,
          top: window.scrollY + rect.top - 360,
          behavior: "instant"
        });
      });
      await expect.poll(() => summary.evaluate(element => (
        Math.round(element.getBoundingClientRect().top)
      ))).toBe(360);
      const before = await summary.evaluate(element => ({
        id: element.closest(".product").dataset.productId || element.closest(".product").dataset.id,
        scrollY: window.scrollY,
        cardTop: element.closest(".product").getBoundingClientRect().top
      }));

      await summary.click();
      await expect(summary.locator("..")).toHaveAttribute("open", "");
      await settleCardHeights();

      const after = await summary.evaluate(element => ({
        scrollY: window.scrollY,
        cardTop: element.closest(".product").getBoundingClientRect().top,
        storyTop: document.querySelector("#historia").getBoundingClientRect().top,
        hash: location.hash,
        modalOpen: document.body.classList.contains("product-modal-open")
      }));
      expect(Math.abs(after.scrollY - before.scrollY), `${before.id} cambió scrollY`).toBeLessThanOrEqual(2);
      expect(Math.abs(after.cardTop - before.cardTop), `${before.id} movió su fila`).toBeLessThanOrEqual(2);
      expect(after.storyTop).toBeGreaterThan(viewport.height);
      expect(after.hash).toBe("");
      expect(after.modalOpen).toBe(false);
    }

    const ravioliSummary = summaries.at(-1);
    const beforeClose = await ravioliSummary.evaluate(element => ({
      scrollY: window.scrollY,
      cardTop: element.closest(".product").getBoundingClientRect().top
    }));
    await ravioliSummary.click();
    await expect(ravioliSummary.locator("..")).not.toHaveAttribute("open", "");
    await settleCardHeights();
    const afterClose = await ravioliSummary.evaluate(element => ({
      scrollY: window.scrollY,
      cardTop: element.closest(".product").getBoundingClientRect().top,
      htmlOverflowAnchor: document.documentElement.style.overflowAnchor,
      bodyOverflowAnchor: document.body.style.overflowAnchor
    }));
    expect(Math.abs(afterClose.scrollY - beforeClose.scrollY)).toBeLessThanOrEqual(2);
    expect(Math.abs(afterClose.cardTop - beforeClose.cardTop)).toBeLessThanOrEqual(2);
    expect(afterClose.htmlOverflowAnchor).toBe("");
    expect(afterClose.bodyOverflowAnchor).toBe("");
  }
});

test("Salados compacta el frente y conserva todas las opciones al ampliar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.getByRole("button", { name: "Salado" }).click();
  const raviolis = page.locator('[data-product-id="raviolis"]');
  const tequenos = page.locator('[data-product-id="tequenos-fit"]');
  const nuggets = page.locator('[data-product-id="nuggets-rora"]');
  await expect(raviolis.locator(".product-front .product-variants")).toHaveCount(2);
  await expect(raviolis.locator(".product-front .product-variants").first()).toBeHidden();
  await expect(raviolis.locator(".product-selection-summary")).toBeVisible();
  await expect(raviolis.locator(".product-selection-summary strong")).toHaveText("180 g · Carne");

  const tequenosBox = await tequenos.boundingBox();
  const raviolisBox = await raviolis.boundingBox();
  expect(tequenosBox.height).toBeGreaterThan(100);
  expect(raviolisBox.height).toBeGreaterThan(100);
  expect(Math.abs(tequenosBox.height - raviolisBox.height)).toBeLessThanOrEqual(1);
  await expect(tequenos).toHaveClass(/product-row-matched/);
  await expect(raviolis).toHaveClass(/product-row-matched/);

  await raviolis.locator(".product-selection-summary").click();
  await expect(raviolis).toHaveClass(/product-expanded/);
  await expect(raviolis.locator(".product-back .product-variants")).toHaveCount(2);
  await expect(raviolis.locator(".product-back .product-variants").first()).toBeVisible();
  await raviolis.locator(".product-back .product-size").selectOption("300 g");
  await raviolis.locator(".product-back .product-variant").selectOption("Carne");
  await raviolis.locator(".product-expanded-media").click();
  await expect(raviolis).not.toHaveClass(/product-expanded/, { timeout: 1500 });
  await expect(raviolis.locator(".product-selection-summary strong")).toHaveText("300 g · Carne");

  const nuggetsBox = await nuggets.boundingBox();
  expect(nuggetsBox.height).toBeLessThan(raviolisBox.height);
  await expect(nuggets).toHaveClass(/product-row-solo/);
  const nuggetsSpacing = await nuggets.evaluate(card => {
    const safety = card.querySelector(".product-front .product-safety")?.getBoundingClientRect();
    const footer = card.querySelector(".product-front .product-footer")?.getBoundingClientRect();
    return safety && footer ? Math.round(footer.top - safety.bottom) : null;
  });
  expect(nuggetsSpacing).not.toBeNull();
  expect(nuggetsSpacing).toBeLessThanOrEqual(16);
  expect(nuggetsBox.height).toBeLessThanOrEqual(440);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("Fonkies calcula cajas iguales, mixtas y extras", async ({ page }) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  await expect(page.locator(".fonkie-builder .fonkie-flavors")).toBeVisible();
  await expect(page.locator(".fonkie-builder .choice-panel")).toHaveAttribute("open", "");
  const firstPlus = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await firstPlus.click();
  await expect(page.locator("#fonkieTotal")).toContainText("15,00");
  await firstPlus.click();
  await expect(page.locator("#fonkieTotal")).toContainText("18,50");
  await page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"] [data-delta="-1"]').click();
  await page.locator('.fonkie-flavor[data-flavor="Pistacho con Chocolate Blanco"] [data-delta="1"]').click();
  await expect(page.locator("#fonkieTotal")).toContainText("20,50");
  await page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"] [data-delta="-1"]').click();
  await expect(page.locator("#fonkieTotal")).toContainText("17,00");
  await expect(page.locator("#addFonkieBox")).toBeEnabled();
  for (let index = 0; index < 8; index += 1) await firstPlus.click();
  await expect(page.locator("#fonkieCount")).toContainText("12 Fonkies");
  await expect(page.locator("#fonkieTotal")).toContainText("45,00");
  await expect(page.locator("#fonkiePriceRule")).toContainText("8 extras");
});

test("Fonkies bloquea cajas de menos de cuatro unidades", async ({ page }) => {
  await openPreview(page);
  await expect(page.locator("#addFonkieBox")).toBeDisabled();
  await expect(page.locator("#fonkieValidation")).toHaveText("Mínimo 4 galletas para armar tu caja.");
  await expect(page.locator('.fonkie-flavor[data-flavor="Chispa de Chocolate Blanco"]')).toHaveCount(1);
  await expect(page.locator('.fonkie-gallery-card img[src="assets/fonkie-white-chocolate-chips-fontana-pro.jpg"]')).toHaveCount(1);
  await expect(page.locator('.fonkie-flavor[data-flavor="Chips Ahoy Fit"]')).toHaveCount(1);
  await expect(page.locator('.fonkie-gallery-card img[src="assets/fonkie-chips-ahoy-fit-fontana-pro.jpg"]')).toHaveCount(1);
  const fonkieGalleryCard = page.locator(".fonkie-gallery-card").first();
  const fonkieGalleryImage = fonkieGalleryCard.locator("img");
  await expect(fonkieGalleryImage).toHaveCSS("object-position", "50% 50%");
  await expect(fonkieGalleryImage).toHaveCSS("object-fit", "contain");
  await expect(fonkieGalleryImage).toHaveCSS("position", "absolute");
  const [fonkieCardBox, fonkieImageBox] = await Promise.all([
    fonkieGalleryCard.boundingBox(),
    fonkieGalleryImage.boundingBox()
  ]);
  expect(fonkieCardBox).not.toBeNull();
  expect(fonkieImageBox).not.toBeNull();
  expect(Math.abs(fonkieImageBox.x - fonkieCardBox.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(fonkieImageBox.y - fonkieCardBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(fonkieImageBox.width - fonkieCardBox.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(fonkieImageBox.height - fonkieCardBox.height)).toBeLessThanOrEqual(1);

  const fombGalleryCard = page.locator(".builder-gallery-card").first();
  const fombGalleryImage = fombGalleryCard.locator("img");
  await expect(fombGalleryImage).toHaveCSS("object-position", "50% 50%");
  await expect(fombGalleryImage).toHaveCSS("object-fit", "contain");
  const [fombCardBox, fombImageBox] = await Promise.all([
    fombGalleryCard.boundingBox(),
    fombGalleryImage.boundingBox()
  ]);
  expect(fombCardBox).not.toBeNull();
  expect(fombImageBox).not.toBeNull();
  expect(Math.abs(fombImageBox.x - fombCardBox.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(fombImageBox.y - fombCardBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(fombImageBox.width - fombCardBox.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(fombImageBox.height - fombCardBox.height)).toBeLessThanOrEqual(1);
});

test("Fonkies respeta el inventario y muestra el máximo sin tapar el carrito", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version: 2,
      settings: { productionWithElectricity: true, stockTodayOpen: true },
      products: [],
      builders: {
        fonkies: {
          visible: true,
          status: "available",
          requiresElectricity: false,
          minimum: 4,
          singlePrice: 15,
          mixedPrice: 17,
          extraPrice: 3.5,
          flavors: [{
            name: "Chips de Chocolate Oscuro",
            ingredients: "Harina de almendra, chocolate vegano oscuro y monkfruit",
            image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
            status: "available",
            stockQuantity: 6
          }]
        }
      }
    }));
  });
  await openPreview(page);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const singleFlavorTrack = page.locator(".fonkie-gallery-track");
  const singleFlavorCard = singleFlavorTrack.locator(":scope > .fonkie-gallery-card");
  await expect(singleFlavorTrack).not.toHaveAttribute("data-gallery-loop", "true");
  await expect(singleFlavorCard).toHaveCount(1);
  await expect(singleFlavorCard).toHaveAttribute("tabindex", "0");
  await singleFlavorCard.focus();
  await expect(singleFlavorCard).toBeFocused();
  await openFlavorChoice(page, ".fonkie-builder");

  const flavor = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"]');
  const plus = flavor.locator('[data-delta="1"]');
  for (let index = 0; index < 8; index += 1) await plus.click();
  await expect(flavor.locator("output")).toHaveText("6");
  await expect(page.locator("#toast")).toContainText("Llegaste al máximo disponible de Chips de Chocolate Oscuro");
  await page.screenshot({ path: testInfo.outputPath("fonkies-stock-6-bloquea-8-movil.png"), fullPage: false });

  await page.locator("#addFonkieBox").click();
  await expect(page.locator("#cartCount")).toHaveText("1");
  await page.locator("#cartButton").click();
  await page.locator('.cart-item .qty button[aria-label^="Sumar "]').click();
  await expect(page.locator(".cart-item .qty b")).toHaveText("1");
  await expect(page.locator("#drawerStatus.show")).toContainText("Llegaste al máximo disponible de Caja de 6 Fonkies");

  const checkCompactCart = async label => {
    await page.waitForTimeout(300);
    const layout = await page.evaluate(() => {
      const drawer = document.querySelector("#drawer");
      const items = document.querySelector("#cartItems");
      const item = document.querySelector(".cart-item");
      const itemCopy = item.children[1];
      const remove = item.querySelector(".remove");
      const status = document.querySelector("#drawerStatus");
      const footer = document.querySelector("#cartFooter");
      const total = footer.querySelector(".total");
      const action = document.querySelector("#continueCheckout");
      const box = element => {
        const rect = element.getBoundingClientRect();
        return { left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom, width:rect.width, height:rect.height };
      };
      const intersects = (first, second) => Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left))
        * Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
      const drawerBox = box(drawer);
      const itemBox = box(item);
      const copyBox = box(itemCopy);
      const removeBox = box(remove);
      const statusBox = box(status);
      const footerBox = box(footer);
      const totalBox = box(total);
      const actionBox = box(action);
      return {
        viewport:{ width:innerWidth, height:innerHeight },
        drawerBox,itemBox,statusBox,footerBox,actionBox,
        cartView:drawer.classList.contains("cart-view"),
        itemToStatus:statusBox.top - itemBox.bottom,
        statusToFooter:footerBox.top - statusBox.bottom,
        statusFooterIntersection:intersects(statusBox, footerBox),
        statusTotalIntersection:intersects(statusBox, totalBox),
        statusActionIntersection:intersects(statusBox, actionBox),
        copyRemoveIntersection:intersects(copyBox, removeBox),
        contained:drawerBox.left >= 0 && drawerBox.right <= innerWidth && drawerBox.top >= 0 && drawerBox.bottom <= innerHeight,
        noHorizontalOverflow:[drawer,items,item,status,footer].every(element => element.scrollWidth <= element.clientWidth + 1)
          && document.documentElement.scrollWidth <= innerWidth,
        actionEnabled:!action.disabled,
        quantity:item.querySelector(".qty b").textContent.trim()
      };
    });
    expect(layout.cartView, label).toBe(true);
    expect(layout.contained, label).toBe(true);
    expect(layout.noHorizontalOverflow, label).toBe(true);
    expect(layout.drawerBox.height, label).toBeLessThan(layout.viewport.height * .78);
    expect(layout.itemToStatus, label).toBeGreaterThanOrEqual(0);
    expect(layout.itemToStatus, label).toBeLessThanOrEqual(20);
    expect(layout.statusToFooter, label).toBeGreaterThanOrEqual(0);
    expect(layout.statusToFooter, label).toBeLessThanOrEqual(20);
    expect(layout.statusFooterIntersection, label).toBe(0);
    expect(layout.statusTotalIntersection, label).toBe(0);
    expect(layout.statusActionIntersection, label).toBe(0);
    expect(layout.copyRemoveIntersection, label).toBe(0);
    expect(layout.actionBox.height, label).toBeGreaterThanOrEqual(44);
    expect(layout.actionEnabled, label).toBe(true);
    expect(layout.quantity, label).toBe("1");
    await page.screenshot({ path:testInfo.outputPath(`carrito-maximo-${label}.png`), fullPage:false });
  };

  await checkCompactCart("390x844");
  await page.locator("#closeCart").click();
  await page.setViewportSize({ width:1366, height:900 });
  await page.locator("#cartButton").click();
  await page.locator('.cart-item .qty button[aria-label^="Sumar "]').click();
  await expect(page.locator("#drawerStatus.show")).toContainText("Llegaste al máximo disponible de Caja de 6 Fonkies");
  await checkCompactCart("1366x900");
});

test("Fomb avisa al alcanzar el máximo disponible de un sabor", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version: 2,
      settings: { productionWithElectricity: true, stockTodayOpen: true },
      products: [],
      builders: {
        fomb: {
          visible: true,
          status: "available",
          minimumQuantity: 4,
          sizes: [{ quantity: 4, price: 15 }],
          flavors: [{
            name: "Pistacho",
            ingredients: "Pistacho y chocolate blanco vegano",
            image: "assets/fomb-pistachio-fontana-pro.jpg",
            status: "available",
            stockQuantity: 2
          }]
        }
      }
    }));
  });
  await openPreview(page);
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await openFlavorChoice(page, ".fomb-builder");
  const flavor = page.locator('.fomb-flavor[data-flavor="Pistacho"]');
  const plus = flavor.locator('[data-delta="1"]');
  await plus.click();
  await plus.click();
  await plus.click();
  await expect(flavor.locator("output")).toHaveText("2");
  await expect(page.locator("#toast")).toContainText("Llegaste al máximo disponible de Pistacho");
});

test("Fonkies configurados para preordenar anuncian entrega en dos días", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version: 2,
      settings: { productionWithElectricity: true, stockTodayOpen: true },
      products: [],
      builders: {
        fonkies: {
          visible: true,
          availabilityMode: "preorder",
          status: "sold-out",
          allowPreorder: true,
          immediate: false,
          minimumBusinessDays: 2,
          requiresElectricity: false,
          minimumQuantity: 4,
          singlePrice: 15,
          mixedPrice: 17,
          extraPrice: 3.5,
          flavors: [{
            name: "Chips de Chocolate Oscuro",
            ingredients: "Harina de almendra y chocolate vegano oscuro",
            image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
            status: "available",
            stockTracked: true
          }]
        }
      }
    }));
  });
  await openPreview(page);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const flavor = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"]');
  await expect(flavor).toContainText("Preordenar · 2 días");
  for (let index = 0; index < 4; index += 1) await flavor.locator('[data-delta="1"]').click();
  await expect(page.locator("#fonkieValidation")).toContainText(/pre-order/i);
  await page.locator("#addFonkieBox").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-choices")).toContainText("PRE-ORDER · 2 días");
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutPreparationGuide")).toContainText("Mínimo 2 días de preparación");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Fonkies y Fomb anuncian el inventario real en galería, selector y vista ampliada", async ({ page }) => {
  test.setTimeout(120_000);
  await installBuilderAvailabilityCatalog(page);
  await stubNonessentialImages(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const availabilityCases = [
    { state: "immediate", copy: "Entrega inmediata" },
    { state: "preorder", copy: "Preordenar · 2 días" },
    { state: "pending", copy: "Disponibilidad por confirmar" }
  ];
  const builders = [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      card: ".fonkie-gallery-card",
      row: ".fonkie-flavor",
      names: [
        "Fonkie con stock real",
        "Fonkie para encargo",
        "Fonkie sin inventario cargado"
      ]
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      card: ".builder-gallery-card",
      row: ".fomb-flavor",
      names: [
        "Fomb con cantidad cargada",
        "Fomb para encargo",
        "Fomb sin inventario cargado"
      ]
    }
  ];

  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    for (const builderCase of builders) {
      await page.getByRole("button", { name: builderCase.filter }).click();
      const builder = page.locator(builderCase.builder);
      await expect(builder).toBeVisible();
      await expect(builder.locator(`${builderCase.card}[data-flavor="${builderCase.names[0]}"]`))
        .toHaveAttribute("role", "button", { timeout: 30_000 });

      for (let index = 0; index < availabilityCases.length; index += 1) {
        const expected = availabilityCases[index];
        const flavorName = builderCase.names[index];
        const compactCard = builder.locator(`${builderCase.card}[data-flavor="${flavorName}"]`);
        await expect(compactCard).toHaveAttribute("data-stock-state", expected.state);
        await expect(compactCard.locator(".builder-flavor-availability")).toHaveText(expected.copy);
        if (expected.state === "preorder") {
          await expect(compactCard).not.toHaveClass(/builder-flavor-sold-out/);
          await expect(compactCard).toHaveCSS("opacity", "1");
        }
        if (expected.state === "pending") await expect(compactCard).not.toContainText("Entrega inmediata");
      }

      await openFlavorChoice(page, builderCase.builder);
      for (let index = 0; index < availabilityCases.length; index += 1) {
        const expected = availabilityCases[index];
        const flavorName = builderCase.names[index];
        const selectorRow = builder.locator(`${builderCase.row}[data-flavor="${flavorName}"]`);
        await expect(selectorRow).toHaveAttribute("data-stock-state", expected.state);
        await expect(selectorRow.locator(".builder-flavor-availability")).toHaveText(expected.copy);
        if (expected.state === "preorder") {
          await expect(selectorRow).not.toHaveClass(/builder-flavor-sold-out/);
          await expect(selectorRow).toHaveCSS("opacity", "1");
        }
        if (expected.state === "pending") await expect(selectorRow).not.toContainText("Entrega inmediata");
      }

      const firstCard = builder.locator(`${builderCase.card}[data-flavor="${builderCase.names[0]}"]`);
      const firstRow = builder.locator(`${builderCase.row}[data-flavor="${builderCase.names[0]}"]`);
      const visibleLabelsFit = await firstCard.evaluate((card, rowSelector) => {
        const cardLabel = card.querySelector(":scope > span");
        const cardAvailability = card.querySelector(".builder-flavor-availability");
        const row = card.closest("article").querySelector(rowSelector);
        const rowName = row?.querySelector(".fonkie-flavor-name");
        const rowAvailability = row?.querySelector(".builder-flavor-availability");
        const stepper = row?.querySelector(".fonkie-stepper");
        const cardBox = card.getBoundingClientRect();
        const cardLabelBox = cardLabel?.getBoundingClientRect();
        const cardAvailabilityBox = cardAvailability?.getBoundingClientRect();
        const rowBox = row?.getBoundingClientRect();
        const rowNameBox = rowName?.getBoundingClientRect();
        const rowAvailabilityBox = rowAvailability?.getBoundingClientRect();
        const stepperBox = stepper?.getBoundingClientRect();
        return {
          cardDisplay: cardAvailability ? getComputedStyle(cardAvailability).display : "",
          cardContained: Boolean(cardLabelBox && cardAvailabilityBox
            && cardAvailabilityBox.left >= cardLabelBox.left - 1
            && cardAvailabilityBox.right <= cardLabelBox.right + 1
            && cardAvailabilityBox.bottom <= cardBox.bottom + 1),
          rowDisplay: rowAvailability ? getComputedStyle(rowAvailability).display : "",
          rowContained: Boolean(rowBox && rowNameBox && rowAvailabilityBox && stepperBox
            && rowAvailabilityBox.left >= rowNameBox.left - 1
            && rowAvailabilityBox.right <= rowNameBox.right + 1
            && rowNameBox.right <= stepperBox.left + 1
            && rowAvailabilityBox.bottom <= rowBox.bottom + 1),
          rowFits: Boolean(row && row.scrollWidth <= row.clientWidth + 1)
        };
      }, `${builderCase.row}[data-flavor="${builderCase.names[0]}"]`);
      expect(visibleLabelsFit.cardDisplay).toBe("block");
      expect(visibleLabelsFit.cardContained).toBe(true);
      expect(visibleLabelsFit.rowDisplay).toBe("block");
      expect(visibleLabelsFit.rowContained).toBe(true);
      expect(visibleLabelsFit.rowFits).toBe(true);
      await firstCard.click();
      const overlay = page.locator(".builder-flavor-flip-card");
      await expect(overlay).toBeVisible();
      for (let index = 0; index < availabilityCases.length; index += 1) {
        const expected = availabilityCases[index];
        await expect(overlay.locator(".builder-flavor-expanded-details h3")).toHaveText(builderCase.names[index]);
        const expandedAvailability = overlay.locator(".builder-flavor-expanded-availability");
        await expect(expandedAvailability).toHaveAttribute("data-stock-state", expected.state);
        await expect(expandedAvailability).toHaveText(expected.copy);
        await expect(overlay.locator(".builder-flavor-quantity-output")).toHaveText("0");
        await expect(overlay.locator(".builder-flavor-quantity")).toHaveAttribute(
          "aria-label",
          `Cantidad de ${builderCase.names[index]} para tu caja`
        );
        await expect(overlay.getByRole("button", { name: `Restar ${builderCase.names[index]}` })).toBeDisabled();
        await expect(overlay.getByRole("button", { name: `Sumar ${builderCase.names[index]}` })).toBeEnabled();
        if (expected.state === "pending") await expect(overlay.locator(".builder-flavor-expanded-details")).not.toContainText("Entrega inmediata");
        if (index < availabilityCases.length - 1) await page.keyboard.press("ArrowRight");
      }

      const overlayFit = await overlay.evaluate(element => {
        const box = element.getBoundingClientRect();
        const availability = element.querySelector(".builder-flavor-expanded-availability");
        return {
          left: box.left,
          right: box.right,
          viewport: window.innerWidth,
          availabilityFits: !availability || availability.scrollWidth <= availability.clientWidth + 1,
          pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth
        };
      });
      expect(overlayFit.left).toBeGreaterThanOrEqual(-1);
      expect(overlayFit.right).toBeLessThanOrEqual(overlayFit.viewport + 1);
      expect(overlayFit.availabilityFits).toBe(true);
      expect(overlayFit.pageFits).toBe(true);
      await overlay.locator(".builder-flavor-expanded-media").click();
      await expect(overlay).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  }
});

test("la disponibilidad seleccionada llega al resumen, carrito y tiempos del checkout", async ({ page }) => {
  test.setTimeout(60_000);
  await installBuilderAvailabilityCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const states = [
    {
      fonkiesName: "Fonkie con stock real",
      fombName: "Fomb con cantidad cargada",
      availability: "immediate",
      summary: "Hay stock real: entrega inmediata.",
      cart: /Entrega inmediata/i
    },
    {
      fonkiesName: "Fonkie para encargo",
      fombName: "Fomb para encargo",
      availability: "preorder",
      summary: "Pre-Order: tu caja estará lista en 2 días.",
      cart: /Pre-Order · 2 días/i
    },
    {
      fonkiesName: "Fonkie sin inventario cargado",
      fombName: "Fomb sin inventario cargado",
      availability: "pending",
      summary: "Disponibilidad por confirmar con Fontana.",
      cart: /Disponibilidad por confirmar/i
    }
  ];
  const builders = [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      row: ".fonkie-flavor",
      nameKey: "fonkiesName",
      validation: "#fonkieValidation",
      add: "#addFonkieBox"
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      row: ".fomb-flavor",
      nameKey: "fombName",
      validation: "#fombValidation",
      add: "#addFombBox"
    }
  ];

  for (const builderCase of builders) {
    await page.getByRole("button", { name: builderCase.filter }).click();
    await openFlavorChoice(page, builderCase.builder);
    for (const expected of states) {
      const flavorName = expected[builderCase.nameKey];
      const row = page.locator(`${builderCase.builder} ${builderCase.row}[data-flavor="${flavorName}"]`);
      const plus = row.locator('[data-delta="1"]');
      const minus = row.locator('[data-delta="-1"]');
      for (let quantity = 0; quantity < 4; quantity += 1) await plus.click();
      await expect(page.locator(`${builderCase.builder} ${builderCase.validation}`)).toHaveText(expected.summary);
      await expect(page.locator(`${builderCase.builder} ${builderCase.add}`)).toBeEnabled();
      await page.locator(`${builderCase.builder} ${builderCase.add}`).click();
      for (let quantity = 0; quantity < 4; quantity += 1) await minus.click();
    }
  }

  await expect(page.locator("#cartCount")).toHaveText("6");
  const storedAvailability = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .map(item => item.inventory?.availability)
    .sort());
  expect(storedAvailability).toEqual([
    "immediate", "immediate", "pending", "pending", "preorder", "preorder"
  ]);

  await page.locator("#cartButton").click();
  for (const builderCase of builders) {
    for (const expected of states) {
      const flavorName = expected[builderCase.nameKey];
      const item = page.locator(".cart-item").filter({ hasText: flavorName });
      await expect(item).toHaveCount(1);
      await expect(item.locator(".cart-choices")).toContainText(expected.cart);
      if (expected.availability === "pending") await expect(item).not.toContainText("Entrega inmediata");
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.locator("#continueCheckout").click();
  const preparationGuide = page.locator("#checkoutPreparationGuide");
  await expect(preparationGuide.locator(".checkout-preparation-row.same-day strong")).toHaveText("Puede pedirse para el mismo día");
  await expect(preparationGuide.locator(".checkout-preparation-row.prepared strong")).toHaveText("Mínimo 2 días de preparación");
  await expect(preparationGuide.locator(".checkout-preparation-row.pending strong")).toHaveText("Tiempo por confirmar");
  const scheduledFlavors = {
    ".same-day": ["Fonkie con stock real", "Fomb con cantidad cargada"],
    ".prepared": ["Fonkie para encargo", "Fomb para encargo"],
    ".pending": ["Fonkie sin inventario cargado", "Fomb sin inventario cargado"]
  };
  const everyScheduledFlavor = Object.values(scheduledFlavors).flat();
  for (const [selector, expectedFlavors] of Object.entries(scheduledFlavors)) {
    const row = preparationGuide.locator(`.checkout-preparation-row${selector}`);
    await expect(row).toContainText("Caja de 4 Fonkies · Un sabor");
    await expect(row).toContainText("Caja de 4 Fomb · Un sabor");
    for (const flavor of expectedFlavors) await expect(row).toContainText(flavor);
    for (const flavor of everyScheduledFlavor.filter(flavor => !expectedFlavors.includes(flavor))) {
      await expect(row).not.toContainText(flavor);
    }
  }
  await expect(page.locator("#deliveryPlanPanel")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.setViewportSize({ width: 1366, height: 900 });
  const checkoutFit = await page.locator("#drawer").evaluate(drawer => ({
    viewport: window.innerWidth,
    width: drawer.getBoundingClientRect().width,
    scrollWidth: drawer.scrollWidth,
    pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth
  }));
  expect(checkoutFit.width).toBeLessThanOrEqual(checkoutFit.viewport);
  expect(checkoutFit.scrollWidth).toBeLessThanOrEqual(checkoutFit.width + 1);
  expect(checkoutFit.pageFits).toBe(true);
  await expect(preparationGuide.locator(".checkout-preparation-row")).toHaveCount(3);
});

test("la tienda hidrata el control de stock desde el catálogo público real", async ({ page }) => {
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  expect(JSON.stringify(state)).not.toContain("stockQuantity");
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));

  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator('.fonkie-gallery-card[data-flavor="Fonkie con stock real"]')).toHaveAttribute("data-stock-state", "immediate");
  await expect(page.locator('.fonkie-gallery-card[data-flavor="Fonkie para encargo"]')).toHaveAttribute("data-stock-state", "preorder");
  await expect(page.locator('.fonkie-gallery-card[data-flavor="Fonkie sin inventario cargado"]')).toHaveAttribute("data-stock-state", "pending");
  await expect(page.locator('.builder-gallery-card[data-flavor="Fomb con cantidad cargada"]')).toContainText("Entrega inmediata");
  await expect(page.locator('.builder-gallery-card[data-flavor="Fomb sin inventario cargado"]')).not.toContainText("Entrega inmediata");
});

test("Stock de hoy exige inventario suficiente para una caja mínima completa", async ({ page }) => {
  let state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.immediate = false;
  state.builders.fomb.immediate = true;
  state.builders.fonkies.immediateBoxAvailable = false;
  state.builders.fomb.immediateBoxAvailable = false;
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));

  await page.goto("http://fontana.localhost:8767/");
  const fonkies = page.locator(".fonkie-builder");
  const fomb = page.locator(".fomb-builder");
  await expect(page.locator('.fonkie-gallery-card[data-flavor="Fonkie con stock real"]')).toHaveAttribute("data-stock-state", "immediate");
  await expect(page.locator('.builder-gallery-card[data-flavor="Fomb con cantidad cargada"]')).toHaveAttribute("data-stock-state", "immediate");
  await expect(fonkies).toHaveAttribute("data-immediate", "false");
  await expect(fomb).toHaveAttribute("data-immediate", "false");
  await expect(fonkies).not.toContainText("STOCK DE HOY");
  await expect(fomb).not.toContainText("STOCK DE HOY");

  await page.getByRole("button", { name: "Stock de hoy" }).click();
  await expect(fonkies).toBeHidden();
  await expect(fomb).toBeHidden();

  state = structuredClone(state);
  state.builders.fonkies.immediateBoxAvailable = true;
  state.builders.fomb.immediateBoxAvailable = true;
  await page.goto("http://fontana.localhost:8767/");
  await expect(fonkies).toHaveAttribute("data-immediate", "true");
  await expect(fomb).toHaveAttribute("data-immediate", "true");
  await expect(fonkies.locator(".builder-admin-tags")).toContainText("DISPONIBLE HOY");
  await expect(fomb.locator(".builder-admin-tags")).toContainText("DISPONIBLE HOY");
  await page.getByRole("button", { name: "Stock de hoy" }).click();
  await expect(fonkies).toBeVisible();
  await expect(fomb).toBeVisible();
});

test("las cajas mixtas heredan el tiempo más conservador", async ({ page }) => {
  await installBuilderAvailabilityCatalog(page);
  await openPreview(page);
  const builders = [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      row: ".fonkie-flavor",
      immediate: "Fonkie con stock real",
      preorder: "Fonkie para encargo",
      pending: "Fonkie sin inventario cargado",
      validation: "#fonkieValidation"
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      row: ".fomb-flavor",
      immediate: "Fomb con cantidad cargada",
      preorder: "Fomb para encargo",
      pending: "Fomb sin inventario cargado",
      validation: "#fombValidation"
    }
  ];

  for (const entry of builders) {
    await page.getByRole("button", { name: entry.filter }).click();
    await openFlavorChoice(page, entry.builder);
    const change = async (name, delta, count) => {
      const button = page.locator(`${entry.builder} ${entry.row}[data-flavor="${name}"] [data-delta="${delta}"]`);
      for (let index = 0; index < count; index += 1) await button.click();
    };
    await change(entry.immediate, 1, 2);
    await change(entry.pending, 1, 2);
    await expect(page.locator(`${entry.builder} ${entry.validation}`)).toHaveText("Disponibilidad por confirmar con Fontana.");
    await change(entry.immediate, -1, 2);
    await change(entry.pending, -1, 2);
    await change(entry.immediate, 1, 2);
    await change(entry.preorder, 1, 2);
    await expect(page.locator(`${entry.builder} ${entry.validation}`)).toHaveText("Pre-Order: tu caja estará lista en 2 días.");
    await change(entry.immediate, -1, 2);
    await change(entry.preorder, -1, 2);
  }
});

test("una caja mixta Pre-Order sigue respetando el stock inmediato", async ({ page }) => {
  const activity = await installDelayedBuilderStockApi(page, 30, 3);
  const builders = [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      row: ".fonkie-flavor",
      immediate: "Fonkie con stock real",
      preorder: "Fonkie para encargo",
      add: "#addFonkieBox",
      kind: "fonkies"
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      row: ".fomb-flavor",
      immediate: "Fomb con cantidad cargada",
      preorder: "Fomb para encargo",
      add: "#addFombBox",
      kind: "fomb"
    }
  ];

  for (const [index, entry] of builders.entries()) {
    if (index) await page.evaluate(() => localStorage.removeItem("fontana-cart-v1"));
    await page.goto("http://fontana.localhost:8767/");
    await page.getByRole("button", { name: entry.filter }).click();
    await openFlavorChoice(page, entry.builder);
    for (const name of [entry.immediate, entry.preorder]) {
      const plus = page.locator(`${entry.builder} ${entry.row}[data-flavor="${name}"] [data-delta="1"]`);
      await plus.click();
      await plus.click();
    }
    await expect(page.locator(entry.add)).toBeEnabled();
    await page.locator(entry.add).click();
    await expect(page.locator("#cartCount")).toHaveText("1");
    await page.locator("#cartButton").click();
    const cartItem = page.locator(".cart-item").filter({ hasText: entry.immediate });
    await expect(cartItem.locator(".cart-choices")).toContainText("PRE-ORDER");

    const requestsBefore = activity.requests.length;
    await cartItem.getByRole("button", { name: "Sumar" }).click();
    await expect.poll(() => activity.requests.length).toBeGreaterThan(requestsBefore);
    await expect(cartItem.locator(".qty b")).toHaveText("1", { timeout: 3_000 });
    expect(activity.requests.slice(requestsBefore).some(request => request.checks?.some(check => (
      check.kind === entry.kind
      && check.flavor === entry.immediate
      && Number(check.quantity) === 4
    )))).toBe(true);
    await page.locator("#closeCart").click();
  }
});

test("las cajas nuevas conservan la clave de inventario en carrito, validación y reserva", async ({ page }) => {
  const state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  const validationPayloads = [];
  const reservationPayloads = [];
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => {
    const preflight = route.request().method() === "OPTIONS";
    if (!preflight) validationPayloads.push(route.request().postDataJSON());
    return route.fulfill({
      status: preflight ? 204 : 200,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type"
      },
      body: preflight ? "" : JSON.stringify({ ok: true })
    });
  });
  await page.route("https://api.fontanasingluten.com/v1/orders/reserve", route => {
    const preflight = route.request().method() === "OPTIONS";
    if (!preflight) reservationPayloads.push(route.request().postDataJSON());
    return route.fulfill({
      status: preflight ? 204 : 409,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type"
      },
      body: preflight ? "" : JSON.stringify({ error: "Reserva detenida por la prueba" })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  const builders = [
    {
      filter: "Fonkies · Galletas",
      builder: ".fonkie-builder",
      row: ".fonkie-flavor",
      card: ".fonkie-gallery-card",
      flavor: "Fonkie con stock real",
      inventoryKey: "fonkie-stock-real",
      add: "#addFonkieBox",
      kind: "fonkies"
    },
    {
      filter: "Fomb · Bombones",
      builder: ".fomb-builder",
      row: ".fomb-flavor",
      card: ".builder-gallery-card",
      flavor: "Fomb con cantidad cargada",
      inventoryKey: "fomb-stock-real",
      add: "#addFombBox",
      kind: "fomb"
    }
  ];
  for (const [index, entry] of builders.entries()) {
    await page.getByRole("button", { name: entry.filter }).click();
    const card = page.locator(`${entry.builder} ${entry.card}[data-flavor="${entry.flavor}"]`);
    await expect(card).toHaveAttribute("data-inventory-key", entry.inventoryKey);
    await openFlavorChoice(page, entry.builder);
    const row = page.locator(`${entry.builder} ${entry.row}[data-flavor="${entry.flavor}"]`);
    await expect(row).toHaveAttribute("data-inventory-key", entry.inventoryKey);
    const plus = row.locator('[data-delta="1"]');
    for (let quantity = 0; quantity < 4; quantity += 1) await plus.click();
    await expect(page.locator(entry.add)).toBeEnabled();
    await page.locator(entry.add).click();
    await expect(page.locator("#cartCount")).toHaveText(String(index + 1));
  }

  const storedBuilders = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .filter(item => item.inventory?.kind === "fonkies" || item.inventory?.kind === "fomb")
    .map(item => ({ id: item.id, kind: item.inventory.kind, flavor: item.inventory.flavors[0] })));
  for (const entry of builders) {
    expect(storedBuilders).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: expect.stringContaining(entry.inventoryKey),
        kind: entry.kind,
        flavor: expect.objectContaining({
          name: entry.flavor,
          inventoryKey: entry.inventoryKey,
          qty: 4
        })
      })
    ]));
    expect(validationPayloads.some(payload => payload.checks?.some(check => (
      check.kind === entry.kind
      && check.flavor === entry.flavor
      && check.inventoryKey === entry.inventoryKey
    )))).toBe(true);
  }

  await fillCheckout(page);
  await page.locator('#checkoutForm button[type="submit"]').click();
  await expect.poll(() => reservationPayloads.length).toBe(1);
  const checkoutValidation = [...validationPayloads].reverse().find(payload => (
    builders.every(entry => payload.checks?.some(check => (
      check.kind === entry.kind && check.inventoryKey === entry.inventoryKey
    )))
  ));
  expect(checkoutValidation).toBeDefined();
  const reservedBuilders = reservationPayloads[0].items.filter(item => (
    item.kind === "fonkies" || item.kind === "fomb"
  ));
  for (const entry of builders) {
    expect(reservedBuilders).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: entry.kind,
        flavors: expect.arrayContaining([
          expect.objectContaining({
            name: entry.flavor,
            inventoryKey: entry.inventoryKey,
            quantity: 4
          })
        ])
      })
    ]));
  }
});

test("un conflicto de idempotencia libera la clave para el siguiente intento", async ({ page }) => {
  const product = {
    id:"ballerine",
    category:"cakes",
    name:"Torta Ballerine",
    price:12,
    image:"assets/ballerine-fontana-pro.jpg",
    description:"Individual para 1–2 personas.",
    ingredients:"Harina de almendra, monkfruit y huevo.",
    weight:"180 G APROX.",
    availabilityMode:"available",
    minimumBusinessDays:0,
    status:"available",
    stockTracked:true,
    visible:true
  };
  const keys = [];
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status:200,
    contentType:"application/json",
    headers:{"access-control-allow-origin":"*"},
    body:JSON.stringify({state:{version:2,settings:{productionWithElectricity:true,stockTodayOpen:true},operations:{verified:true,electricityEnabled:true},products:[product],builders:{}}})
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => route.fulfill({
    status:route.request().method() === "OPTIONS" ? 204 : 200,
    contentType:"application/json",
    headers:{"access-control-allow-origin":"*","access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type"},
    body:route.request().method() === "OPTIONS" ? "" : JSON.stringify({ok:true})
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/reserve", route => {
    const preflight = route.request().method() === "OPTIONS";
    if (!preflight) keys.push(route.request().postDataJSON().clientKey);
    return route.fulfill({
      status:preflight ? 204 : 409,
      contentType:"application/json",
      headers:{"access-control-allow-origin":"*","access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type"},
      body:preflight ? "" : JSON.stringify({error:"La solicitud anterior cambió.",code:"idempotency_conflict"})
    });
  });

  await page.goto("/");
  await page.locator('[data-product-id="ballerine"] .product-front .add').click();
  await fillCheckout(page);
  const submit = page.locator('#checkoutForm button[type="submit"]');
  await submit.click();
  await expect.poll(() => keys.length).toBe(1);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => keys.length).toBe(2);
  expect(keys[1]).not.toBe(keys[0]);
});

test("un carrito guardado se reconcilia con el inventario vigente", async ({ page }) => {
  await installBuilderAvailabilityCatalog(page);
  await page.addInitScript(cart => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify(cart));
  }, [
    {
      id: "fonkie-box-old-preorder",
      productId: "fonkie-box",
      name: "Caja vieja de Fonkies",
      price: 15,
      choices: "4 Fonkie para encargo · ENTREGA INMEDIATA",
      inventory: { kind: "fonkies", flavors: [{ name: "Fonkie para encargo", qty: 4, preorder: false, stockState: "immediate" }], preorder: false, availability: "immediate" },
      qty: 1
    },
    {
      id: "fomb-box-4-0-4-0-0",
      productId: "fomb-box",
      name: "Caja vieja de Fomb",
      price: 15,
      choices: "4 Fomb con cantidad cargada · DISPONIBILIDAD POR CONFIRMAR",
      inventory: { kind: "fomb", flavors: [{ name: "Fomb con cantidad cargada", qty: 4, preorder: false, stockState: "pending" }], boxSize: 4, extraCount: 0, preorder: false, availability: "pending" },
      qty: 1
    },
    {
      id: "fonkie-box-old-removed",
      productId: "fonkie-box",
      name: "Caja con sabor retirado",
      price: 15,
      choices: "4 Sabor retirado · ENTREGA INMEDIATA",
      inventory: { kind: "fonkies", flavors: [{ name: "Sabor retirado", qty: 4, preorder: false, stockState: "immediate" }], preorder: false, availability: "immediate" },
      qty: 1
    }
  ]);

  await openPreview(page);
  const reconciled = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .map(item => ({ name: item.name, choices: item.choices, availability: item.inventory?.availability })));
  expect(reconciled).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "Pre-order · Caja vieja de Fonkies", availability: "preorder" }),
    expect.objectContaining({ name: "Caja vieja de Fomb", availability: "immediate" }),
    expect.objectContaining({ name: "Caja con sabor retirado", availability: "unavailable" })
  ]));

  await page.locator("#cartButton").click();
  const removedFlavor = page.locator(".cart-item").filter({ hasText: "Sabor retirado" });
  await expect(removedFlavor.locator(".cart-choices")).toContainText("TEMPORALMENTE NO DISPONIBLE");
  await expect(page.locator("#continueCheckout")).toBeDisabled();
  await removedFlavor.locator(".remove").click();
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutPreparationGuide .same-day")).toContainText("Caja vieja de Fomb");
  await expect(page.locator("#checkoutPreparationGuide .prepared")).toContainText("Caja vieja de Fonkies");
});

test("el carrito migra claves una vez, sobrevive renombres y rechaza sabores recreados", async ({ page }) => {
  let state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  state.builders.fonkies.flavors = [{
    ...state.builders.fonkies.flavors[0],
    name: "Fonkie original",
    inventoryKey: "fonkie-identidad-estable"
  }];
  state.builders.fomb.flavors = [{
    ...state.builders.fomb.flavors[0],
    name: "Fomb original",
    inventoryKey: "fomb-identidad-estable"
  }];
  await page.addInitScript(cart => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify(cart));
  }, [
    {
      id: "fonkie-legado-sin-clave",
      productId: "fonkie-box",
      name: "Caja legado Fonkies",
      price: 15,
      image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
      choices: "4 Fonkie original · ENTREGA INMEDIATA",
      inventory: {
        kind: "fonkies",
        flavors: [{ name: "Fonkie original", qty: 4, preorder: false, stockState: "immediate" }],
        preorder: false,
        availability: "immediate"
      },
      qty: 1
    },
    {
      id: "fomb-legado-sin-clave",
      productId: "fomb-box",
      name: "Caja legado Fomb",
      price: 15,
      image: "assets/fomb-pistachio-fontana-pro.jpg",
      choices: "4 Fomb original · ENTREGA INMEDIATA",
      inventory: {
        kind: "fomb",
        flavors: [{ name: "Fomb original", qty: 4, preorder: false, stockState: "immediate" }],
        boxSize: 4,
        extraCount: 0,
        preorder: false,
        availability: "immediate"
      },
      qty: 1
    }
  ]);
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => {
    const preflight = route.request().method() === "OPTIONS";
    return route.fulfill({
      status: preflight ? 204 : 200,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type"
      },
      body: preflight ? "" : JSON.stringify({ ok: true })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  const readBuilderCart = () => page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .filter(item => item.inventory?.kind === "fonkies" || item.inventory?.kind === "fomb")
    .map(item => ({
      kind: item.inventory.kind,
      choices: item.choices,
      availability: item.inventory.availability,
      flavor: item.inventory.flavors[0]
    })));
  expect(await readBuilderCart()).toEqual(expect.arrayContaining([
    expect.objectContaining({
      kind: "fonkies",
      flavor: expect.objectContaining({ name: "Fonkie original", inventoryKey: "fonkie-identidad-estable" })
    }),
    expect.objectContaining({
      kind: "fomb",
      flavor: expect.objectContaining({ name: "Fomb original", inventoryKey: "fomb-identidad-estable" })
    })
  ]));

  state = structuredClone(state);
  state.builders.fonkies.flavors[0].name = "Fonkie renombrado";
  state.builders.fomb.flavors[0].name = "Fomb renombrado";
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeVisible();
  expect(await readBuilderCart()).toEqual(expect.arrayContaining([
    expect.objectContaining({
      kind: "fonkies",
      choices: expect.stringContaining("Fonkie renombrado"),
      availability: "immediate",
      flavor: expect.objectContaining({ name: "Fonkie renombrado", inventoryKey: "fonkie-identidad-estable" })
    }),
    expect.objectContaining({
      kind: "fomb",
      choices: expect.stringContaining("Fomb renombrado"),
      availability: "immediate",
      flavor: expect.objectContaining({ name: "Fomb renombrado", inventoryKey: "fomb-identidad-estable" })
    })
  ]));

  await page.locator("#backToCart").click();
  state = structuredClone(state);
  state.builders.fonkies.flavors[0].inventoryKey = "fonkie-identidad-recreada";
  state.builders.fomb.flavors[0].inventoryKey = "fomb-identidad-recreada";
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeHidden();
  await expect(page.locator("#drawerStatus")).toContainText("temporalmente no disponible");
  const recreated = await readBuilderCart();
  expect(recreated).toEqual(expect.arrayContaining([
    expect.objectContaining({
      kind: "fonkies",
      availability: "unavailable",
      flavor: expect.objectContaining({ name: "Fonkie renombrado", inventoryKey: "fonkie-identidad-estable", stockState: "unavailable" })
    }),
    expect.objectContaining({
      kind: "fomb",
      availability: "unavailable",
      flavor: expect.objectContaining({ name: "Fomb renombrado", inventoryKey: "fomb-identidad-estable", stockState: "unavailable" })
    })
  ]));
  await expect(page.locator("#continueCheckout")).toBeDisabled();
});

test("reordenar sabores no fusiona cajas distintas de Fonkies ni Fomb", async ({ page }) => {
  const catalog = createBuilderAvailabilityState();
  catalog.builders.fonkies.flavors = [
    catalog.builders.fonkies.flavors[2],
    catalog.builders.fonkies.flavors[0],
    catalog.builders.fonkies.flavors[1]
  ];
  catalog.builders.fomb.flavors = [
    catalog.builders.fomb.flavors[2],
    catalog.builders.fomb.flavors[0],
    catalog.builders.fomb.flavors[1]
  ];
  await page.addInitScript(({ state, cart }) => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify(state));
    localStorage.setItem("fontana-cart-v1", JSON.stringify(cart));
  }, {
    state: catalog,
    cart: [
      {
        id: "fonkie-box-4-0-0",
        productId: "fonkie-box",
        name: "Caja de 4 Fonkies · Un sabor",
        price: 15,
        image: "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg",
        choices: "4 Fonkie con stock real · ENTREGA INMEDIATA",
        inventory: {
          kind: "fonkies",
          flavors: [{ name: "Fonkie con stock real", qty: 4, preorder: false, stockState: "immediate" }],
          preorder: false,
          availability: "immediate"
        },
        qty: 1
      },
      {
        id: "fomb-box-4-0-4-0-0",
        productId: "fomb-box",
        name: "Caja de 4 Fomb · Un sabor",
        price: 15,
        image: "assets/fomb-pistachio-fontana-pro.jpg",
        choices: "4 Fomb con cantidad cargada · ENTREGA INMEDIATA",
        inventory: {
          kind: "fomb",
          flavors: [{ name: "Fomb con cantidad cargada", qty: 4, preorder: false, stockState: "immediate" }],
          boxSize: 4,
          extraCount: 0,
          preorder: false,
          availability: "immediate"
        },
        qty: 1
      }
    ]
  });

  await openPreview(page);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const pendingFonkiePlus = page.locator('.fonkie-flavor[data-flavor="Fonkie sin inventario cargado"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await pendingFonkiePlus.click();
  await page.locator("#addFonkieBox").click();

  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await openFlavorChoice(page, ".fomb-builder");
  const pendingFombPlus = page.locator('.fomb-flavor[data-flavor="Fomb sin inventario cargado"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await pendingFombPlus.click();
  await page.locator("#addFombBox").click();

  const builders = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .filter(item => item.inventory?.kind === "fonkies" || item.inventory?.kind === "fomb")
    .map(item => ({
      id: item.id,
      kind: item.inventory.kind,
      qty: item.qty,
      flavors: item.inventory.flavors.map(flavor => flavor.name)
    })));
  expect(builders).toHaveLength(4);
  expect(new Set(builders.map(item => item.id)).size).toBe(4);
  expect(builders.every(item => item.qty === 1)).toBe(true);
  expect(builders.filter(item => item.kind === "fonkies").map(item => item.flavors[0]).sort()).toEqual([
    "Fonkie con stock real",
    "Fonkie sin inventario cargado"
  ]);
  expect(builders.filter(item => item.kind === "fomb").map(item => item.flavors[0]).sort()).toEqual([
    "Fomb con cantidad cargada",
    "Fomb sin inventario cargado"
  ]);
});

test("checkout bloquea la compra si el stock se agota sin activar preordenar", async ({ page }) => {
  let state = {
    ...createBuilderAvailabilityState(),
    operations: { verified: true, electricityEnabled: true }
  };
  await page.route("https://api.fontanasingluten.com/v1/catalog", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ state })
  }));
  await page.route("https://api.fontanasingluten.com/v1/orders/validate", route => {
    const preflight = route.request().method() === "OPTIONS";
    return route.fulfill({
      status: preflight ? 204 : 200,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type"
      },
      body: preflight ? "" : JSON.stringify({ ok: true })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const plus = page.locator('.fonkie-flavor[data-flavor="Fonkie con stock real"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await plus.click();
  await page.locator("#addFonkieBox").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item .cart-choices")).toContainText("ENTREGA INMEDIATA");

  state = structuredClone(state);
  const flavor = state.builders.fonkies.flavors.find(item => item.name === "Fonkie con stock real");
  flavor.status = "sold-out";
  flavor.stockTracked = true;
  await page.locator("#continueCheckout").click();

  await expect(page.locator("#checkoutForm")).toBeHidden();
  await expect(page.locator("#drawerStatus")).toContainText("temporalmente no disponible");
  const reconciled = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")[0]);
  expect(reconciled.inventory).toMatchObject({ availability: "unavailable", preorder: false });
  expect(reconciled.inventory.flavors).toEqual([
    expect.objectContaining({ name: "Fonkie con stock real", preorder: false, stockState: "unavailable" })
  ]);
});

test("ningún producto agotado pasa a preordenar sin que la dueña lo elija", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version: 2,
      settings: { productionWithElectricity: true, stockTodayOpen: true },
      products: [
        {id:"salado-cero",category:"salado",name:"Salado de prueba",price:12,image:"assets/tequenos-fit-fontana-pro.jpg",description:"Listo para preparar.",ingredients:"Harina y queso.",weight:"1 PAQUETE",status:"sold-out",stockQuantity:0,visible:true,allowPreorder:false,minimumBusinessDays:0},
        {id:"torta-cero",category:"cakes",name:"Torta de prueba",price:40,image:"assets/chocolate-fontana-v2.jpg",description:"Torta completa.",ingredients:"Harina de almendra.",weight:"1 KG",status:"sold-out",stockQuantity:0,visible:true,allowPreorder:false,minimumBusinessDays:2},
        {id:"torta-sin-precio",category:"cakes",name:"Torta sin precio",price:null,image:"assets/layer-cake-fontana-pro.webp",description:"Se cotiza según el diseño.",ingredients:"Harina de almendra.",weight:"1 KG",status:"sold-out",stockQuantity:0,visible:true,allowPreorder:false,minimumBusinessDays:2}
      ],
      builders: {}
    }));
  });
  await openPreview(page);
  const salado = page.locator('[data-product-id="salado-cero"]');
  await expect(salado.locator(".product-tags")).toContainText("AGOTADO");
  await expect(salado.locator(".product-front .add")).toHaveCount(0);
  await salado.locator(".product-media").first().click();
  await expect(salado).toHaveClass(/product-flipped/);
  await expect(salado.locator(".product-back .add")).toHaveCount(0);
  await expect(salado.locator(".product-quote")).toHaveCount(0);
  await expect(page.locator("#cartCount")).toHaveText("0");
  await expect(page.locator('[data-product-id="torta-cero"] .add')).toHaveCount(0);
  const unpriced = page.locator('[data-product-id="torta-sin-precio"]');
  await expect(unpriced.locator(".product-quote")).toHaveText("Consultar por WhatsApp");
  await expect(unpriced.locator(".product-quote")).not.toContainText("Preguntar disponibilidad");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("todas las tarjetas compactas mantienen la información dentro y los agotados no muestran consulta", async ({ page }) => {
  test.setTimeout(90_000);
  const loadErrors = [];
  page.on("pageerror", error => loadErrors.push(error.message));
  page.on("requestfailed", request => {
    if (["script", "document"].includes(request.resourceType())) loadErrors.push(`${request.url()}: ${request.failure()?.errorText}`);
  });
  const soldOutIds = ["cachito-fit", "tequenos-fit", "raviolis", "san-pellegrino"];
  const expectedWeights = new Map([
    ["cachito-fit", "3 UNIDADES"],
    ["tequenos-fit", "12 UNIDADES"],
    ["raviolis", "180 G / 300 G"],
    ["san-pellegrino", "330 ML"],
    ["tevia-durazno", "360 ML"]
  ]);

  await page.setViewportSize({ width:390, height:844 });
  await openPreview(page);
  await page.evaluate(ids => {
    const soldOut = new Set(ids);
    const products = window.FONTANA_CONFIG.dynamicCatalog.map(product => {
      if (soldOut.has(product.id)) {
        const unavailableProduct = {
          ...product,
          availabilityMode:"sold-out",
          status:"sold-out",
          stockTracked:true,
          stockQuantity:0,
          allowPreorder:false,
          immediate:false
        };
        if (product.id === "raviolis") {
          unavailableProduct.variants = [
            { name:"Ricotta de cabra y espinaca", status:"available" },
            { name:"Carne", status:"available" }
          ];
        }
        return unavailableProduct;
      }
      if (product.id === "tevia-durazno") {
        return {
          ...product,
          availabilityMode:"available",
          status:"available",
          stockTracked:true,
          stockQuantity:8,
          allowPreorder:false,
          immediate:true
        };
      }
      return product;
    });
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version:2,
      settings:{productionWithElectricity:true,stockTodayOpen:true},
      operations:{verified:true,electricityEnabled:true},
      products
    }));
  }, soldOutIds);

  for (const viewport of [{ width:375, height:844 }, { width:390, height:844 }, { width:1366, height:900 }]) {
    await page.setViewportSize(viewport);
    await page.reload();
    const cards = page.locator(".product.product-flip-ready");
    await expect(page.locator('[data-product-id="tevia-durazno"]')).toHaveClass(/product-flip-ready/).catch(error => {
      error.message += `\nBrowser load errors: ${JSON.stringify(loadErrors)}`;
      throw error;
    });
    await page.evaluate(() => document.fonts?.ready);
    await expect(page.locator(".catalog-group-grid.product-height-syncing")).toHaveCount(0);
    await expect(cards.locator(".product-quote").filter({ hasText:"Preguntar disponibilidad" })).toHaveCount(0);

    for (const [id, weight] of expectedWeights) {
      const card = page.locator(`.product[data-product-id="${id}"]`);
      await expect(card.locator(".product-front .diet")).toHaveText(weight);
      if (soldOutIds.includes(id)) {
        await expect(card.locator(".product-tags")).toContainText("AGOTADO");
        await expect(card.locator(".product-front .add")).toHaveCount(0);
        await expect(card.locator(".product-quote")).toHaveCount(0);
      }
    }

    const tevia = page.locator('[data-product-id="tevia-durazno"]');
    await expect(tevia.locator(".product-front .add")).toBeEnabled();
    await expect(tevia.locator(".product-front .product-quote")).toHaveCount(0);
    await expect(page.locator('[data-product-id="raviolis"] .product-front .product-selection-summary')).toContainText("180 g · Ricotta de cabra y espinaca");

    const layout = await page.locator([...expectedWeights.keys()].map(id => `.product[data-product-id="${id}"]`).join(",")).evaluateAll(elements => {
      const visible = node => {
        const box = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
      };
      const fits = (child, parent) => {
        const inner = child.getBoundingClientRect();
        const outer = parent.getBoundingClientRect();
        return inner.left >= outer.left - 1 && inner.right <= outer.right + 1
          && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
      };
      return {
        cards:elements.map(card => {
          const front = card.querySelector(".product-front");
          const measured = [
            front,
            front.querySelector(".product-body"),
            front.querySelector(".product-top"),
            front.querySelector("h3"),
            front.querySelector(".price"),
            front.querySelector("p"),
            front.querySelector(".product-dietary-seals"),
            front.querySelector(".product-selection-summary"),
            front.querySelector(".product-selection-summary strong"),
            front.querySelector(".product-safety"),
            front.querySelector(".product-footer"),
            front.querySelector(".diet"),
            front.querySelector(".product-quantity-control"),
            front.querySelector(".add")
          ].filter(node => node && visible(node));
          const descendants = [
            ...front.querySelectorAll(".product-media,.product-body,.product-body>*,.product-top>*,.product-dietary-seals>*,.product-selection-summary>*,.product-footer>*")
          ].filter(visible);
          return {
            id:card.dataset.productId,
            outside:descendants.filter(node => !fits(node, card)).map(node => node.className || node.tagName),
            clipped:measured.filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 2).map(node => node.className || node.tagName)
          };
        }).sort((left, right) => left.id.localeCompare(right.id)),
        pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      };
    });
    expect(layout, `tarjetas compactas en ${viewport.width}x${viewport.height}`).toEqual({
      cards:[...expectedWeights.keys()].sort().map(id => ({ id, outside:[], clipped:[] })),
      pageOverflow:0
    });
  }

  const raviolis = page.locator('[data-product-id="raviolis"]');
  await openProductCard(page, raviolis);
  await expect(raviolis.locator(".product-back .product-quote")).toHaveCount(0);
  await expect(raviolis.locator(".product-back .product-size")).toBeDisabled();
  await expect(raviolis.locator(".product-back .product-variant")).toBeDisabled();
  await closeProductCard(page);
});

test("los selectores de Fonkies y Fomb son compactos en escritorio y pueden plegarse", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openPreview(page);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const panel = page.locator(".fonkie-builder .choice-panel");
  await expect(panel).not.toHaveAttribute("open", "");
  await expect(page.locator(".fonkie-flavors")).toBeHidden();
  const collapsedPanel = await panel.boundingBox();
  expect(collapsedPanel.height).toBeLessThanOrEqual(45);
  await panel.locator("summary").click();
  const columns = await page.locator(".fonkie-flavors").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(2);
  await expectFlavorSelectorReadable(page.locator(".fonkie-flavors"));
  await panel.locator("summary").click();
  await expect(page.locator(".fonkie-flavors")).toBeHidden();
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await expect(page.locator(".fomb-flavors")).toBeHidden();
  await openFlavorChoice(page, ".fomb-builder");
  const fombColumns = await page.locator(".fomb-flavors").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length);
  expect(fombColumns).toBe(2);
  await expectFlavorSelectorReadable(page.locator(".fomb-flavors"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("el selector móvil de Fonkies distribuye los sabores en una columna legible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const columns = await page.locator(".fonkie-flavors").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(1);
  const lastFlavor = page.locator(".fonkie-flavor").last();
  await expect(lastFlavor).toHaveCSS("grid-column-start", "auto");
  await expect(lastFlavor).toHaveCSS("grid-column-end", "auto");
  const firstBox = await page.locator(".fonkie-flavor").first().boundingBox();
  const lastBox = await lastFlavor.boundingBox();
  expect(Math.abs(firstBox.width - lastBox.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(firstBox.x - lastBox.x)).toBeLessThanOrEqual(1);
  // Long labels may wrap differently with classic scrollbars. Preserve all text
  // and controls rather than impose an OS-specific fixed row height.
  expect(await page.locator(".fonkie-flavor").evaluateAll(items => items.every(item =>
    item.scrollWidth <= item.clientWidth + 1 && item.scrollHeight <= item.clientHeight + 1
  ))).toBe(true);
  await expectFlavorSelectorReadable(page.locator(".fonkie-flavors"));
  await expect(page.locator('.fonkie-flavor[data-flavor="Chispa de Chocolate Blanco"] [data-delta="1"]')).toBeVisible();
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await openFlavorChoice(page, ".fomb-builder");
  expect(await page.locator(".fomb-flavor").evaluateAll(items => items.every(item =>
    item.scrollWidth <= item.clientWidth + 1 && item.scrollHeight <= item.clientHeight + 1
  ))).toBe(true);
  await expectFlavorSelectorReadable(page.locator(".fomb-flavors"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("la torta de pistacho mantiene el producto centrado en su tarjeta", async ({ page }) => {
  await openPreview(page);
  const image = page.locator('[data-product-id="pistacho-clasico"] .product-media img');
  await expect(image).toHaveAttribute("src", "assets/pistacho-fontana-v4.webp");
  await expect(image).toHaveCSS("object-position", "50% 50%");
  await expect(image).toHaveCSS("transform", "matrix(1.25, 0, 0, 1.25, 0, 0)");
});

test("los tres sellos alimentarios son compactos y simétricos", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const seals = page.locator(".dietary-seal");
  await expect(seals).toHaveCount(3);
  await expect(seals.nth(0)).toContainText("Sin gluten");
  await expect(seals.nth(1)).toContainText("Sin azúcar");
  await expect(seals.nth(2)).toContainText("Sin lactosa");
  await expect(page.locator(".dietary-seal-icon")).toHaveCount(3);
  await expect(page.locator(".dietary-seal-icon circle")).toHaveCount(6);
  const boxes = await seals.evaluateAll(elements => elements.map(element => element.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x, y, width, height })));
  expect(Math.max(...boxes.map(box => box.y)) - Math.min(...boxes.map(box => box.y))).toBeLessThanOrEqual(1);
  expect(Math.max(...boxes.map(box => box.width)) - Math.min(...boxes.map(box => box.width))).toBeLessThanOrEqual(1);
  const sealGroupBox = await page.locator(".dietary-seals").boundingBox();
  const introBox = await page.locator(".menu-intro").boundingBox();
  expect(sealGroupBox.width).toBeLessThanOrEqual(210);
  expect(sealGroupBox.y).toBeGreaterThanOrEqual(introBox.y + introBox.height);
  expect(sealGroupBox.x).toBeLessThanOrEqual(introBox.x + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator(".menu-intro").scrollIntoViewIfNeeded();
  await expect(page.locator(".menu-title-letter").last()).toHaveCSS("opacity", "1");
  await page.locator("#menu .section-head").screenshot({ path: testInfo.outputPath("sellos-menu-movil.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const desktopBoxes = await seals.evaluateAll(elements => elements.map(element => element.getBoundingClientRect()).map(({ y, width }) => ({ y, width })));
  expect(Math.max(...desktopBoxes.map(box => box.y)) - Math.min(...desktopBoxes.map(box => box.y))).toBeLessThanOrEqual(1);
  expect(Math.max(...desktopBoxes.map(box => box.width)) - Math.min(...desktopBoxes.map(box => box.width))).toBeLessThanOrEqual(1);
  await page.locator("#menu .section-head").screenshot({ path: testInfo.outputPath("sellos-menu-escritorio.png") });
});

test("la portada ocupa la primera vista antes de presentar el menú", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const heroBox = await page.locator(".hero").boundingBox();
  const menuBox = await page.locator("#menu").boundingBox();
  expect(heroBox.height).toBeGreaterThanOrEqual(730);
  expect(menuBox.y).toBeGreaterThanOrEqual(840);
  await expect(page.locator(".hero-logo")).toBeVisible();
  await expect(page.locator(".hero-scroll")).toBeVisible();
  await expect(page.locator(".hero-scroll")).toHaveAttribute("href", "#menu");
});

test("las pestañas superiores conservan contraste al seleccionarlas en móvil", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const menuLink = page.locator('.nav-links a[href="#menu"]');
  await menuLink.hover();
  await expect(menuLink).toHaveCSS("color", "rgb(79, 22, 81)");
  await expect(menuLink).toHaveCSS("background-color", "rgba(110, 35, 111, 0.09)");
  await page.screenshot({ path: testInfo.outputPath("navegacion-activa-contraste-movil.png"), fullPage: false });
});

test("el nombre entra en ola y las hojas aparecen detrás de la F sin fuente", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const logo = page.locator(".hero-logo");
  const wordSlices = page.locator(".hero-logo-word-slice");
  const leafStage = page.locator(".hero-logo-leaves-stage");
  const leaves = page.locator(".hero-logo-leaf");
  await expect(wordSlices).toHaveCount(7);
  await expect(wordSlices.first()).toHaveCSS("animation-name", "wordmark-wave-in");
  await expect(wordSlices.first()).toHaveCSS("animation-duration", "1.15s");
  await expect(wordSlices.first()).toHaveCSS("animation-delay", "0.16s");
  await expect(wordSlices.last()).toHaveCSS("animation-delay", "0.67s");
  await expect(leafStage).toHaveCSS("animation-name", "leaf-sprout-in");
  await expect(leafStage).toHaveCSS("animation-delay", "0.58s");
  await expect(leafStage).toHaveCSS("animation-duration", "0.9s");
  await expect(leaves).toHaveCount(2);
  await expect(leaves.first()).toBeVisible();
  await expect(leaves.last()).toBeVisible();
  await expect(leaves.first()).toHaveCSS("animation-name", "leaf-upper-breeze");
  await expect(leaves.last()).toHaveCSS("animation-name", "leaf-lower-breeze");
  await expect(leaves.first()).toHaveCSS("animation-duration", "7.4s");
  await expect(leaves.last()).toHaveCSS("animation-duration", "8.2s");
  await expect(page.locator(".hero-logo-water, .hero-water-stage, .hero-water-stream")).toHaveCount(0);
  await expect(page.locator(".hero-logo-mark")).not.toHaveClass(/hero-water-trial/);
  const logoSize = await logo.evaluate(element => ({ width: element.offsetWidth, height: element.offsetHeight }));
  const leafCanvasSize = await page.locator(".hero-logo-leaves").evaluate(element => ({ width: element.clientWidth, height: element.clientHeight }));
  expect(leafCanvasSize).toEqual(logoSize);
  await expect(page.locator("path.hero-logo-leaf-art")).toHaveCount(2);
  await expect(page.locator("image.hero-logo-leaf-art")).toHaveCount(0);
  await expect(page.locator("feDisplacementMap")).toHaveCount(0);
  await expect(page.locator('animate[attributeName="d"]')).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath("hojas-ocultas-al-cargar.png"), fullPage: false });
  const keyframeRotations = await leaves.evaluateAll(elements => elements.map(element => element.getAnimations()[0].effect.getKeyframes().map(frame => {
    const match = String(frame.transform).match(/rotate\((-?[\d.]+)deg\)/);
    return match ? Number(match[1]) : 0;
  })));
  keyframeRotations.forEach(rotations => {
    const amplitude = Math.max(...rotations) - Math.min(...rotations);
    expect(amplitude).toBeGreaterThanOrEqual(12);
    expect(amplitude).toBeLessThanOrEqual(12.5);
  });
  const firstTransform = await leaves.evaluateAll(elements => elements.map(element => getComputedStyle(element).transform));
  const firstShapes = await page.locator("path.hero-logo-leaf-art").evaluateAll(elements => elements.map(element => {
    const box = element.getBBox();
    return { x:box.x, y:box.y, width:box.width, height:box.height };
  }));
  await page.waitForTimeout(1200);
  const secondTransform = await leaves.evaluateAll(elements => elements.map(element => getComputedStyle(element).transform));
  const secondShapes = await page.locator("path.hero-logo-leaf-art").evaluateAll(elements => elements.map(element => {
    const box = element.getBBox();
    return { x:box.x, y:box.y, width:box.width, height:box.height };
  }));
  await page.screenshot({ path: testInfo.outputPath("hojas-asomandose-detras-de-la-f.png"), fullPage: false });
  expect(secondTransform).not.toEqual(firstTransform);
  expect(secondTransform[0]).not.toBe(secondTransform[1]);
  expect(secondShapes).not.toEqual(firstShapes);
  await page.waitForTimeout(800);
  await expect(page.locator(".hero-logo-wordmark")).toHaveCSS("visibility", "hidden");
  await expect(logo).toHaveCSS("clip-path", /^inset\(0px(?: 0px 0%)?\)$/);
  await expect(leafStage).toHaveCSS("opacity", "1");
  await page.screenshot({ path: testInfo.outputPath("hojas-asomandose-movil.png"), fullPage: false });

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: testInfo.outputPath("hojas-asomandose-escritorio.png"), fullPage: false });

  await page.evaluate(() => window.scrollTo(0, document.querySelector(".hero").offsetHeight + 120));
  await expect(leaves.first()).toHaveCSS("animation-play-state", "paused");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(leaves.first()).toHaveCSS("animation-play-state", "running");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(wordSlices.first()).toHaveCSS("animation-name", "none");
  await expect(wordSlices.first()).toHaveCSS("opacity", "0");
  await expect(wordSlices.first()).toHaveCSS("visibility", "hidden");
  await expect(page.locator(".hero-logo-wordmark")).toHaveCSS("visibility", "hidden");
  await expect(logo).toHaveCSS("clip-path", "none");
  await expect(leafStage).toHaveCSS("animation-name", "none");
  await expect(leafStage).toHaveCSS("opacity", "1");
  await expect(leaves.first()).toHaveCSS("animation-name", "none");
  await expect(leaves.last()).toHaveCSS("animation-name", "none");
  await expect(leaves.first()).toHaveCSS("transform", "none");
  await expect(leaves.last()).toHaveCSS("transform", "none");
  const reducedShape = await page.locator("path.hero-logo-leaf-art").first().evaluate(element => {
    const box = element.getBBox();
    return { x:box.x, y:box.y, width:box.width, height:box.height };
  });
  await page.waitForTimeout(500);
  const reducedShapeAfterWait = await page.locator("path.hero-logo-leaf-art").first().evaluate(element => {
    const box = element.getBBox();
    return { x:box.x, y:box.y, width:box.width, height:box.height };
  });
  Object.keys(reducedShape).forEach(key => {
    expect(Math.abs(reducedShapeAfterWait[key] - reducedShape[key])).toBeLessThan(0.5);
  });
});

test("¿Es para ti? abre una vista propia con el mensaje, los sellos y el acceso al menú", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const section = page.locator("#para-ti");
  await expect(section).not.toBeVisible();
  await page.locator("#nav").getByRole("link", { name: "¿Es para ti?", exact: true }).click();
  await expect(section).toHaveAttribute("open", "");
  await expect(section.getByRole("heading", { name: "¿Fontana es para ti?" })).toBeVisible();
  await expect(section).toContainText("en Fontana creamos para ti");
  await expect(section).toContainText("¿Listo para probar la diferencia?");
  await expect(section.locator(".fit-benefit")).toHaveCount(3);
  await expect(section.locator(".fit-benefit")).toHaveText(["Sin gluten", "Sin azúcar", "Sin lactosa"]);
  const menuLink = section.getByRole("link", { name: "Explorar nuestro menú" });
  await expect(menuLink).toHaveAttribute("href", "#menu");
  await expect(menuLink).toHaveCSS("color", "rgb(247, 239, 248)");
  await expect(menuLink).toHaveCSS("background-color", "rgb(79, 22, 81)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({ path: testInfo.outputPath("para-ti-movil.png") });
  await menuLink.click();
  await expect(section).not.toBeVisible();
  await expect(page).toHaveURL(/#menu$/);
  await expect(page.locator("#menu h2")).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator("#nav").getByRole("link", { name: "¿Es para ti?", exact: true }).click();
  await expect(section).toHaveAttribute("open", "");
  await section.screenshot({ path: testInfo.outputPath("para-ti-escritorio.png") });
  await section.getByRole("button", { name: "Cerrar ¿Es para ti?" }).click();
  await expect(section).not.toBeVisible();
});

test("cada producto muestra solo sus sellos alimentarios confirmados", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const ballerine = page.locator('[data-product-id="ballerine"]');
  await expect(ballerine.locator(".product-dietary-seal")).toHaveCount(3);
  await expect(ballerine.locator(".product-dietary-seal")).toHaveText(["Sin gluten", "Sin azúcar", "Sin lactosa"]);
  const tequenos = page.locator('[data-product-id="tequenos-fit"]');
  await expect(tequenos.locator(".product-dietary-seal")).toHaveCount(2);
  await expect(tequenos.locator(".product-dietary-seals")).not.toContainText("Sin lactosa");
  await expect(page.locator('[data-product-id="agua-minalba-600"] .product-dietary-seal')).toHaveCount(0);
  await expect(page.locator(".fonkie-builder .builder-dietary-seals .product-dietary-seal")).toHaveCount(3);
  const fombSeals = page.locator(".fomb-builder .builder-dietary-seals .product-dietary-seal");
  await expect(fombSeals).toHaveCount(4);
  await expect(fombSeals).toHaveText(["Sin gluten", "Sin azúcar", "Sin lactosa", "Sin huevo"]);
  await page.locator(".fomb-builder .builder-dietary-seals").screenshot({ path: testInfo.outputPath("sellos-fomb-movil.png") });
  await expect(ballerine.locator(".product-dietary-seal circle")).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await ballerine.screenshot({ path: testInfo.outputPath("sellos-producto-movil.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await ballerine.screenshot({ path: testInfo.outputPath("sellos-producto-escritorio.png") });
});

test("Fomb calcula automáticamente los bombones extra desde la selección", async ({ page }) => {
  await openPreview(page);
  await expect(page.locator(".fomb-builder")).toHaveCount(1);
  await expect(page.locator('.builder-gallery-card img[src="assets/fomb-raffaello-fontana-pro.jpg"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await openFlavorChoice(page, ".fomb-builder");
  await expect(page.locator(".fomb-flavors")).toBeVisible();
  await expect(page.locator(".fomb-builder .builder-head p")).toContainText("se suma automáticamente como extra");
  await expect(page.getByRole("button", { name: "Sumar extra" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Restar extra" })).toHaveCount(0);
  await expect(page.locator("#addFombBox")).toBeDisabled();
  await expect(page.locator("#fombTotal")).toContainText("15,00");
  const pistachoPlus = page.locator('.fomb-flavor[data-flavor="Pistacho"] [data-delta="1"]');
  const pistachoCount = page.locator('.fomb-flavor[data-flavor="Pistacho"] output');
  for (let index = 0; index < 4; index += 1) {
    await pistachoPlus.click();
    await expect(pistachoCount).toHaveText(String(index + 1));
  }
  await expect(page.locator("#fombRule")).toContainText("Caja de un solo sabor");
  await expect(page.locator("#addFombBox")).toBeEnabled();
  await page.locator('.fomb-flavor[data-flavor="Pistacho"] [data-delta="-1"]').click();
  await page.locator('.fomb-flavor[data-flavor="Dubai"] [data-delta="1"]').click();
  await expect(page.locator("#fombRule")).toContainText("Caja mixta");
  await page.locator("#addFombBox").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item h4")).toContainText("Caja de 4 Fomb · Mixta");
  await expect(page.locator(".cart-choices")).toContainText("3 Pistacho, 1 Dubai");
  await page.locator("#closeCart").click();

  await pistachoPlus.click();
  await expect(page.locator("#fombCount")).toContainText("5 Fomb");
  await expect(page.locator("#fombRule")).toContainText("4 + 1 bombón extra");
  await expect(page.locator("#fombTotal")).toContainText("18,50");
  await expect(page.locator("#addFombBox")).toBeEnabled();
  await page.locator("#addFombBox").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item h4")).toContainText(["Caja de 4 Fomb · Mixta", "Caja de 5 Fomb · Mixta"]);
  await expect(page.locator(".cart-item").last()).toContainText("REF 18,50");
  await page.locator("#closeCart").click();

  let selectedTotal = 5;
  const advanceTo = async target => {
    while (selectedTotal < target) {
      await pistachoPlus.click();
      selectedTotal += 1;
      await expect(pistachoCount).toHaveText(String(selectedTotal - 1));
    }
  };
  for (const tier of [
    { total:6, price:"22,00", extras:"4 + 2 bombones extra" },
    { total:8, price:"29,00", extras:"4 + 4 bombones extra" },
    { total:11, price:"39,50", extras:"4 + 7 bombones extra" }
  ]) {
    await advanceTo(tier.total);
    await expect(page.locator("#fombTotal")).toContainText(tier.price);
    await expect(page.locator("#fombRule")).toContainText(tier.extras);
    await expect(page.locator('input[name="fombSize"][value="4"]')).toBeChecked();
  }

  await advanceTo(12);
  await expect(page.locator("#fombTotal")).toContainText("30,00");
  await expect(page.locator('input[name="fombSize"][value="12"]')).toBeChecked();
  await expect(page.locator("#fombRule")).not.toContainText("extra");
  await expect(page.locator("#addFombBox")).toBeEnabled();
  await page.locator("#addFombBox").click();
  const twelveBox = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .find(item => item.name.includes("Caja de 12 Fomb")));
  expect(twelveBox).toMatchObject({ price:30, inventory:{kind:"fomb",boxSize:12,extraCount:0} });

  await advanceTo(13);
  await expect(page.locator("#fombTotal")).toContainText("33,50");
  await expect(page.locator("#fombRule")).toContainText("12 + 1 bombón extra");
  await expect(page.locator('input[name="fombSize"][value="12"]')).toBeChecked();
  await page.locator("#addFombBox").click();
  const thirteenBox = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .find(item => item.name.includes("Caja de 13 Fomb")));
  expect(thirteenBox).toMatchObject({ price:33.5, inventory:{kind:"fomb",boxSize:12,extraCount:1} });
  await page.locator("#cartButton").click();
  const thirteenCartItem = page.locator(".cart-item").filter({ hasText:"Caja de 13 Fomb" });
  await expect(thirteenCartItem).toContainText("REF 33,50");
  await expect(thirteenCartItem.locator(".cart-choices")).toContainText("12 Pistacho, 1 Dubai");
  await page.locator("#closeCart").click();

  const pistachoMinus = page.locator('.fomb-flavor[data-flavor="Pistacho"] [data-delta="-1"]');
  await pistachoMinus.click();
  await pistachoMinus.click();
  selectedTotal = 11;
  await expect(pistachoCount).toHaveText("10");
  await expect(page.locator("#fombTotal")).toContainText("39,50");
  await expect(page.locator("#fombRule")).toContainText("4 + 7 bombones extra");
  await expect(page.locator('input[name="fombSize"][value="4"]')).toBeChecked();

  const sizePanel = page.locator(".fomb-builder .choice-panel").filter({ has:page.locator('input[name="fombSize"]') });
  if (!(await sizePanel.getAttribute("open"))) await sizePanel.locator("summary").click();
  await page.locator('input[name="fombSize"][value="12"]').check();
  await expect(page.locator("#fombTotal")).toContainText("30,00");
  await expect(page.locator("#fombValidation")).toContainText("Falta 1 bombón");
  await expect(page.locator("#addFombBox")).toBeDisabled();
  await page.locator('input[name="fombSize"][value="4"]').check();
  await expect(page.locator("#fombTotal")).toContainText("39,50");
  await expect(page.locator("#addFombBox")).toBeEnabled();
});

test("Fomb corrige una caja de 12 guardada con el tramo anterior y conserva WhatsApp", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id:"fomb-box-4-8-12-0-0-0",
      productId:"fomb-box",
      name:"Caja de 12 Fomb · Un sabor",
      price:43,
      image:"assets/fomb-pistachio-fontana-pro.jpg",
      ingredients:"Pistacho y chocolate blanco vegano",
      choices:"12 Pistacho",
      inventory:{kind:"fomb",flavors:[{name:"Pistacho",qty:12,preorder:false}],boxSize:4,extraCount:8,preorder:false},
      qty:1
    }]));
  });
  await openPreview(page);

  const migrated = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")[0]);
  expect(migrated).toMatchObject({
    id:expect.stringMatching(/^fomb-box-v2-12-0-/),
    price:30,
    inventory:{kind:"fomb",boxSize:12,extraCount:0}
  });
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item")).toContainText("Caja de 12 Fomb · Un sabor");
  await expect(page.locator(".cart-item")).toContainText("REF 30,00");
  await page.locator("#closeCart").click();

  await fillCheckout(page);
  await page.locator('#checkoutForm button[type="submit"]').click();
  const message = await page.evaluate(() => window.__copiedOrder);
  expect(message).toContain("Caja de 12 Fomb · Un sabor");
  expect(message).toContain("REF 30,00");
  expect(message).toContain("*Total estimado: REF 30,00*");
});

test("el servidor aplica automáticamente el tramo Fomb alcanzado", async () => {
  const { fombPricingMatchesRequest, resolveFombPricing } = await import("../backend/src/pricing.mjs");
  const builder = {sizes:[{quantity:4,price:15},{quantity:12,price:30}],extraPrice:3.5};
  const expectations = [
    [4, {boxSize:4,extraCount:0,unitPriceCents:1500}],
    [6, {boxSize:4,extraCount:2,unitPriceCents:2200}],
    [8, {boxSize:4,extraCount:4,unitPriceCents:2900}],
    [11, {boxSize:4,extraCount:7,unitPriceCents:3950}],
    [12, {boxSize:12,extraCount:0,unitPriceCents:3000}],
    [13, {boxSize:12,extraCount:1,unitPriceCents:3350}],
    [20, {boxSize:12,extraCount:8,unitPriceCents:5800}]
  ];
  expectations.forEach(([total, expected]) => expect(resolveFombPricing(builder, total)).toEqual(expected));
  expect(resolveFombPricing(builder, 3)).toBeNull();
  const twelvePricing = resolveFombPricing(builder, 12);
  expect(fombPricingMatchesRequest(twelvePricing, {boxSize:12,extraCount:0})).toBe(true);
  expect(fombPricingMatchesRequest(twelvePricing, {boxSize:4,extraCount:8})).toBe(false);
  expect(fombPricingMatchesRequest(twelvePricing, {})).toBe(true);
  const workerSource = readFileSync("backend/src/worker.js", "utf8");
  expect(workerSource).toContain("fombPricingMatchesRequest(pricing, requested)");
  expect(workerSource).toContain('throw new Error("pricing_changed")');
});

test("las galerías de Fonkies y Fomb ocupan todo el marco y mantienen el producto centrado", async ({ page }, testInfo) => {
  await openPreview(page);
  const galleries = [
    { filter: "Fonkies · Galletas", selector: ".fonkie-gallery", track: ".fonkie-gallery-track", card: ".fonkie-gallery-card", heading: "Galería de Fonkies", screenshot: "galeria-fonkies-movil.png" },
    { filter: "Fomb · Bombones", selector: ".builder-gallery", track: ".builder-gallery-track", card: ".builder-gallery-card", heading: "Galería Fomb", screenshot: "galeria-fomb-movil.png" }
  ];
  for (const item of galleries) {
    await page.getByRole("button", { name: item.filter }).click();
    const selector = item.selector;
    const gallery = page.locator(selector);
    const track = gallery.locator(item.track);
    const card = track.locator(item.card).first();
    const image = card.locator("img");
    await expect(gallery.locator("summary")).toContainText(item.heading);
    await expect(track).toBeVisible();
    await expect(gallery.locator(".gallery-swipe-cue")).toContainText("Desliza para ver más");
    await expect(image).toHaveCSS("object-fit", "contain");
    await expect(image).toHaveCSS("object-position", "50% 50%");
    const fillsTrack = await card.evaluate(element => {
      const cardBox = element.getBoundingClientRect();
      const trackBox = element.parentElement.getBoundingClientRect();
      return Math.abs(cardBox.width - trackBox.width) < 1 && Math.abs(cardBox.left - trackBox.left) < 1;
    });
    expect(fillsTrack).toBe(true);
    const centered = await track.evaluate(element => {
      const parent = element.parentElement.getBoundingClientRect();
      const own = element.getBoundingClientRect();
      return Math.abs((own.left + own.width / 2) - (parent.left + parent.width / 2)) < 1;
    });
    expect(centered).toBe(true);
    await gallery.locator("summary").click();
    await expect(track).toBeHidden();
    await gallery.locator("summary").click();
    await expect(track).toBeVisible();
    await track.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(item.screenshot), fullPage: false });
  }
});

test("el carrusel compacto móvil responde a contacto táctil real en Fonkies y Fomb", async ({ browser }) => {
  test.slow();
  const context = await browser.newContext({
    baseURL: process.env.FONTANA_BASE_URL || "http://127.0.0.1:8767",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce"
  });
  const page = await context.newPage();

  try {
    await openPreview(page);
    const cdp = await context.newCDPSession(page);
    let nextTouchId = 700;

    const touchGesture = async (track, {
      startX = .78,
      endX = .22,
      startY = .5,
      endY = .5,
      steps = 8,
      stepDelayMs = 18,
      finish = "touchEnd"
    } = {}) => {
      await track.scrollIntoViewIfNeeded();
      const box = await track.boundingBox();
      expect(box).toBeTruthy();
      const touchId = nextTouchId++;
      const point = progress => ({
        x: box.x + (box.width * (startX + ((endX - startX) * progress))),
        y: box.y + (box.height * (startY + ((endY - startY) * progress))),
        id: touchId,
        radiusX: 3,
        radiusY: 3,
        force: 1
      });

      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [point(0)]
      });
      for (let step = 1; step <= steps; step += 1) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [point(step / steps)]
        });
        if (stepDelayMs) await page.waitForTimeout(stepDelayMs);
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: finish,
        touchPoints: []
      });
    };

    const expectCenteredCurrentCard = async (track, cardSelector, expectedIndex) => {
      await expect(track).toHaveAttribute("data-gallery-state", "idle");
      await expect(track).toHaveAttribute("data-gallery-index", String(expectedIndex));
      const state = await track.evaluate((element, options) => {
        const cards = [...element.querySelectorAll(options.cardSelector)];
        const current = cards[options.expectedIndex];
        const trackBox = element.getBoundingClientRect();
        const cardBox = current?.getBoundingClientRect();
        return {
          currentCount: cards.filter(card => card.getAttribute("aria-current") === "true").length,
          currentIndex: cards.findIndex(card => card.getAttribute("aria-current") === "true"),
          centerDistance: cardBox
            ? Math.abs((cardBox.left + (cardBox.width / 2)) - (trackBox.left + (trackBox.width / 2)))
            : Number.POSITIVE_INFINITY
        };
      }, { cardSelector, expectedIndex });
      expect(state.currentCount).toBe(1);
      expect(state.currentIndex).toBe(expectedIndex);
      expect(state.centerDistance).toBeLessThanOrEqual(1);
    };

    const galleries = [
      { filter: "Fonkies · Galletas", track: ".fonkie-gallery-track", card: ".fonkie-gallery-card" },
      { filter: "Fomb · Bombones", track: ".builder-gallery-track", card: ".builder-gallery-card" }
    ];

    for (const item of galleries) {
      await page.getByRole("button", { name: item.filter }).click();
      const track = page.locator(item.track);
      const cards = track.locator(`:scope > ${item.card}`);
      const overlay = page.locator(".builder-flavor-flip-card");
      await expect(track).toBeVisible();
      await expectCenteredCurrentCard(track, item.card, 0);

      await track.evaluate(element => {
        element.__fontanaTrustedTouchAudit = [];
        ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"]
          .forEach(type => element.addEventListener(type, event => {
            element.__fontanaTrustedTouchAudit.push({
              type: event.type,
              trusted: event.isTrusted,
              lostFromChild: event.type === "lostpointercapture" && event.target !== element
            });
          }, { capture: true }));
      });

      await touchGesture(track, { startX: .78, endX: .66, steps: 2, stepDelayMs: 4 });
      await expectCenteredCurrentCard(track, item.card, 1);
      await expect(overlay).toHaveCount(0);

      const audit = await track.evaluate(element => element.__fontanaTrustedTouchAudit);
      for (const eventType of ["pointerdown", "pointermove", "pointerup"]) {
        expect(audit.some(event => event.type === eventType && event.trusted)).toBe(true);
      }
      expect(audit.some(event => event.type === "lostpointercapture"
        && event.trusted
        && event.lostFromChild)).toBe(true);

      await touchGesture(track, { startX: .88, endX: .08, steps: 12, stepDelayMs: 24 });
      await expectCenteredCurrentCard(track, item.card, 2);
      await touchGesture(track, { startX: .18, endX: .82, steps: 2, stepDelayMs: 4 });
      await expectCenteredCurrentCard(track, item.card, 1);

      const current = cards.nth(1);
      const expectedFlavor = (await current.getAttribute("data-flavor")
        || (await current.locator("span").textContent())?.replace(/\s·\sPre-Order\s*$/i, "").trim()
        || "");
      expect(expectedFlavor).toBeTruthy();
      const currentBox = await current.boundingBox();
      expect(currentBox).toBeTruthy();
      await page.touchscreen.tap(
        currentBox.x + (currentBox.width * .5),
        currentBox.y + (currentBox.height * .45)
      );
      await expect(overlay).toHaveAttribute("data-flavor", expectedFlavor);
      await expect(current).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(overlay).toHaveCount(0);
      await expect(current).toHaveAttribute("aria-expanded", "false");

      await touchGesture(track, { startX: .22, endX: .78 });
      await expectCenteredCurrentCard(track, item.card, 0);

      await track.scrollIntoViewIfNeeded();
      const scrollBefore = await page.evaluate(() => scrollY);
      await touchGesture(track, { startX: .5, endX: .5, startY: .7, endY: .25 });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrollBefore + 30);
      await expectCenteredCurrentCard(track, item.card, 0);
      await expect(overlay).toHaveCount(0);

      await track.scrollIntoViewIfNeeded();
      const diagonalScrollBefore = await page.evaluate(() => scrollY);
      await touchGesture(track, {
        startX: .6,
        endX: .5,
        startY: .68,
        endY: .5,
        steps: 8,
        stepDelayMs: 14
      });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(diagonalScrollBefore + 20);
      await expectCenteredCurrentCard(track, item.card, 0);
      await expect(overlay).toHaveCount(0);

      await touchGesture(track, {
        startX: .78,
        endX: .44,
        steps: 4,
        finish: "touchCancel"
      });
      await expectCenteredCurrentCard(track, item.card, 0);
      await expect(overlay).toHaveCount(0);
    }
  } finally {
    await context.close();
  }
});

test("las galerías compactas de Fonkies y Fomb mantienen un anillo infinito sin frenos", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubNonessentialImages(page);
  await openPreview(page);

  const modulo = (value, total) => ((value % total) + total) % total;
  let nextPointerId = 200;

  const dispatchGesture = (track, cardSelector, direction, settings = {}) => track.evaluate(async (element, options) => {
    const box = element.getBoundingClientRect();
    const vertical = options.direction === "vertical";
    const startX = vertical
      ? box.left + (box.width * .5)
      : box.left + (box.width * (options.direction === "forward" ? .78 : .22));
    const endX = vertical
      ? startX + 4
      : startX + (box.width * options.travel * (options.direction === "forward" ? -1 : 1));
    const startY = box.top + (box.height * (vertical ? .34 : .5));
    const endY = vertical ? box.top + (box.height * .72) : startY;
    const eventOptions = (x, y, buttons) => ({
      pointerId: options.pointerId,
      pointerType: "touch",
      isPrimary: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons,
      bubbles: true,
      cancelable: true
    });
    const before = Number.parseInt(element.dataset.galleryIndex || "-1", 10);
    const cards = [...element.querySelectorAll(options.cardSelector)];
    const visitedNearest = [];
    const sampleNearest = () => {
      const trackBox = element.getBoundingClientRect();
      const center = trackBox.left + (trackBox.width / 2);
      let nearestIndex = -1;
      let nearestDistance = Number.POSITIVE_INFINITY;
      cards.forEach((card, index) => {
        const cardBox = card.getBoundingClientRect();
        const distance = Math.abs((cardBox.left + (cardBox.width / 2)) - center);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });
      if (visitedNearest.at(-1) !== nearestIndex) visitedNearest.push(nearestIndex);
    };
    element.dispatchEvent(new PointerEvent("pointerdown", eventOptions(startX, startY, 1)));
    sampleNearest();
    for (let step = 1; step <= options.steps; step += 1) {
      const progress = step / options.steps;
      element.dispatchEvent(new PointerEvent("pointermove", eventOptions(
        startX + ((endX - startX) * progress),
        startY + ((endY - startY) * progress),
        1
      )));
      sampleNearest();
      if (options.delayMs) await new Promise(resolve => setTimeout(resolve, options.delayMs));
    }
    element.dispatchEvent(new PointerEvent("pointerup", eventOptions(endX, endY, 0)));
    return {
      before,
      after: Number.parseInt(element.dataset.galleryIndex || "-1", 10),
      state: element.dataset.galleryState,
      scrollLeft: element.scrollLeft,
      currentCount: cards.filter(card => card.getAttribute("aria-current") === "true").length,
      visitedNearest
    };
  }, {
    direction,
    pointerId: nextPointerId++,
    cardSelector,
    travel: settings.travel ?? .56,
    steps: settings.steps ?? 2,
    delayMs: settings.delayMs ?? 0
  });

  const expectRestingIndex = async (track, cardSelector, expectedIndex) => {
    await expect(track).toHaveAttribute("data-gallery-state", "idle");
    await expect(track).toHaveAttribute("data-gallery-index", String(expectedIndex));
    const resting = await track.evaluate((element, options) => {
      const cards = [...element.querySelectorAll(options.cardSelector)];
      const current = cards[options.expectedIndex];
      const trackBox = element.getBoundingClientRect();
      const currentBox = current?.getBoundingClientRect();
      return {
        scrollLeft: element.scrollLeft,
        currentCount: cards.filter(card => card.getAttribute("aria-current") === "true").length,
        currentIndex: cards.findIndex(card => card.getAttribute("aria-current") === "true"),
        accessibleCount: cards.filter(card => card.getAttribute("aria-hidden") !== "true").length,
        hiddenCardsValid: cards.every((card, index) => index === options.expectedIndex
          ? card.getAttribute("aria-hidden") === null && card.getAttribute("tabindex") === "0"
          : card.getAttribute("aria-hidden") === "true" && card.getAttribute("tabindex") === "-1"),
        centerDistance: currentBox
          ? Math.abs((currentBox.left + (currentBox.width / 2)) - (trackBox.left + (trackBox.width / 2)))
          : Number.POSITIVE_INFINITY
      };
    }, { cardSelector, expectedIndex });
    expect(resting.scrollLeft).toBe(0);
    expect(resting.currentCount).toBe(1);
    expect(resting.currentIndex).toBe(expectedIndex);
    expect(resting.accessibleCount).toBe(1);
    expect(resting.hiddenCardsValid).toBe(true);
    expect(resting.centerDistance).toBeLessThanOrEqual(1);
  };

  const dispatchRapidBurst = async (track, cardSelector, direction, count) => {
    const signatures = [];
    const states = [];
    const scrollPositions = [];
    for (let turn = 0; turn < count; turn += 1) {
      const sample = await track.evaluate((element, options) => {
        const cards = [...element.querySelectorAll(options.cardSelector)];
        const box = element.getBoundingClientRect();
        const forward = options.direction === "forward";
        const startX = box.left + (box.width * (forward ? .78 : .22));
        const endX = box.left + (box.width * (forward ? .22 : .78));
        const y = box.top + (box.height * .5);
        const eventOptions = (x, buttons) => ({
          pointerId: options.pointerId,
          pointerType: "touch",
          isPrimary: true,
          clientX: x,
          clientY: y,
          button: 0,
          buttons,
          bubbles: true,
          cancelable: true
        });
        element.dispatchEvent(new PointerEvent("pointerdown", eventOptions(startX, 1)));
        element.dispatchEvent(new PointerEvent("pointermove", eventOptions((startX + endX) / 2, 1)));
        element.dispatchEvent(new PointerEvent("pointermove", eventOptions(endX, 1)));
        element.dispatchEvent(new PointerEvent("pointerup", eventOptions(endX, 0)));
        return {
          signature: cards.map(card => card.style.transform).join("|"),
          state: element.dataset.galleryState,
          scrollLeft: element.scrollLeft
        };
      }, { cardSelector, direction, pointerId: nextPointerId++ });
      signatures.push(sample.signature);
      states.push(sample.state);
      scrollPositions.push(sample.scrollLeft);
      // Leave enough real time for requestAnimationFrame to advance before the
      // next contact interrupts it. A synchronous loop cannot exercise that path.
      await page.waitForTimeout(55);
    }
    return { signatures, states, scrollPositions };
  };

  const dispatchWheelBurst = (track, direction, count = 1, magnitude = .72) => track.evaluate((element, options) => {
    const width = element.getBoundingClientRect().width;
    const results = [];
    for (let turn = 0; turn < options.count; turn += 1) {
      const wheel = new WheelEvent("wheel", {
        deltaX: width * options.magnitude * options.direction,
        deltaY: 0,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        bubbles: true,
        cancelable: true
      });
      results.push({ prevented: !element.dispatchEvent(wheel), scrollLeft: element.scrollLeft });
    }
    return { results, state: element.dataset.galleryState };
  }, { direction, count, magnitude });

  const dispatchWheelTimeline = (track, samples) => track.evaluate(async (element, timeline) => {
    const results = [];
    for (const sample of timeline) {
      const wheel = new WheelEvent("wheel", {
        deltaX: sample.deltaX,
        deltaY: 0,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        bubbles: true,
        cancelable: true
      });
      results.push({
        prevented: !element.dispatchEvent(wheel),
        state: element.dataset.galleryState,
        index: element.dataset.galleryIndex,
        scrollLeft: element.scrollLeft
      });
      if (sample.waitAfter) {
        await new Promise(resolve => setTimeout(resolve, sample.waitAfter));
      }
    }
    return results;
  }, samples);

  const galleries = [
    { filter: "Fonkies · Galletas", track: ".fonkie-gallery-track", card: ".fonkie-gallery-card" },
    { filter: "Fomb · Bombones", track: ".builder-gallery-track", card: ".builder-gallery-card" }
  ];

  for (const item of galleries) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: item.filter }).click();
    const track = page.locator(item.track);
    const cards = track.locator(":scope > " + item.card);

    await expect(track).toBeVisible();
    await expect(track).toHaveAttribute("data-gallery-loop", "true", { timeout: 30_000 });
    await expect(track).toHaveAttribute("data-gallery-state", "idle");
    await expect(track).toHaveAttribute("data-gallery-index", "0");
    await expect(track.locator(
      ':scope > [data-gallery-loop-copy], :scope > .flavor-gallery-loop-card'
    )).toHaveCount(0);

    const cardCount = await cards.count();
    expect(cardCount).toBeGreaterThan(1);
    await expect(track.locator(`${item.card}[role="button"][aria-label^="Ver detalles de"]`)).toHaveCount(cardCount);
    await expect(track.getByRole("button", { name: /Ver detalles de/ })).toHaveCount(1);
    await expectRestingIndex(track, item.card, 0);

    let expectedIndex = 0;
    const distanceAndSpeedCases = [
      { direction: "forward", travel: .12, steps: 2, delayMs: 0 },
      { direction: "forward", travel: 3.25, steps: 10, delayMs: 0 },
      { direction: "reverse", travel: .14, steps: 8, delayMs: 18 },
      { direction: "reverse", travel: 2.75, steps: 12, delayMs: 18 }
    ];
    for (const gesture of distanceAndSpeedCases) {
      const before = expectedIndex;
      const delta = gesture.direction === "forward" ? 1 : -1;
      expectedIndex = modulo(expectedIndex + delta, cardCount);
      const result = await dispatchGesture(track, item.card, gesture.direction, gesture);
      expect(result.before).toBe(before);
      expect(result.after).toBe(expectedIndex);
      expect(result.visitedNearest.every(index => index === before || index === expectedIndex)).toBe(true);
      await expectRestingIndex(track, item.card, expectedIndex);
    }
    expect(expectedIndex).toBe(0);

    for (const direction of ["forward", "reverse"]) {
      const delta = direction === "forward" ? 1 : -1;
      for (let turn = 0; turn < 67; turn += 1) {
        const before = expectedIndex;
        expectedIndex = modulo(expectedIndex + delta, cardCount);
        const result = await dispatchGesture(track, item.card, direction);
        expect(result.before).toBe(before);
        expect(result.after).toBe(expectedIndex);
        expect(result.after).not.toBe(before);
        expect(result.state).toBe("idle");
        expect(result.scrollLeft).toBe(0);
        expect(result.currentCount).toBe(1);
      }
    }
    expect(expectedIndex).toBe(0);
    await expectRestingIndex(track, item.card, expectedIndex);

    await cards.nth(expectedIndex).focus();
    await dispatchGesture(track, item.card, "forward");
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await expect(cards.nth(expectedIndex)).toBeFocused();
    await dispatchGesture(track, item.card, "reverse");
    expectedIndex = modulo(expectedIndex - 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await expect(cards.nth(expectedIndex)).toBeFocused();

    const vertical = await dispatchGesture(track, item.card, "vertical");
    expect(vertical.before).toBe(expectedIndex);
    expect(vertical.after).toBe(expectedIndex);
    expect(vertical.state).toBe("idle");
    expect(vertical.scrollLeft).toBe(0);
    await expectRestingIndex(track, item.card, expectedIndex);

    let current = cards.nth(expectedIndex);
    await current.focus();
    await current.press("ArrowRight");
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    current = cards.nth(expectedIndex);
    await current.press("ArrowLeft");
    expectedIndex = modulo(expectedIndex - 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    current = cards.nth(expectedIndex);
    await current.press("End");
    expectedIndex = cardCount - 1;
    await expectRestingIndex(track, item.card, expectedIndex);

    current = cards.nth(expectedIndex);
    await current.press("Home");
    expectedIndex = 0;
    await expectRestingIndex(track, item.card, expectedIndex);

    for (let turn = 0; turn < Math.min(3, cardCount - 1); turn += 1) {
      current = cards.nth(expectedIndex);
      await current.press("ArrowRight");
      expectedIndex = modulo(expectedIndex + 1, cardCount);
    }
    await expectRestingIndex(track, item.card, expectedIndex);

    await page.setViewportSize({ width: 430, height: 844 });
    await page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    await expectRestingIndex(track, item.card, expectedIndex);

    await page.setViewportSize({ width: 1366, height: 900 });
    await track.scrollIntoViewIfNeeded();
    const desktopTrackBox = await track.boundingBox();
    expect(desktopTrackBox).toBeTruthy();
    await page.mouse.move(
      desktopTrackBox.x + (desktopTrackBox.width / 2),
      desktopTrackBox.y + (desktopTrackBox.height / 2)
    );
    await page.mouse.wheel(desktopTrackBox.width * 3.4, 0);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.mouse.wheel(desktopTrackBox.width * -3.4, 0);
    expectedIndex = modulo(expectedIndex - 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await cards.nth(expectedIndex).focus();

    await dispatchGesture(track, item.card, "forward");
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await page.waitForTimeout(40);
    const uninterruptedMotion = await track.evaluate(async element => {
      const signature = () => [...element.children].map(card => card.style.transform).join("|");
      const box = element.getBoundingClientRect();
      const x = box.left + (box.width * .5);
      const y = box.top + (box.height * .5);
      const pointerId = 910;
      const eventOptions = (clientX, clientY, buttons) => ({
        pointerId,
        pointerType: "touch",
        isPrimary: true,
        clientX,
        clientY,
        button: 0,
        buttons,
        bubbles: true,
        cancelable: true
      });
      const beforeContact = signature();
      element.dispatchEvent(new PointerEvent("pointerdown", eventOptions(x, y, 1)));
      await new Promise(resolve => setTimeout(resolve, 80));
      const duringContact = signature();
      await new Promise(resolve => setTimeout(resolve, 320));
      element.dispatchEvent(new PointerEvent("pointerup", eventOptions(x, y, 0)));
      const current = element.querySelector('[aria-current="true"]');
      const click = new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y });
      const clickPrevented = current ? !current.dispatchEvent(click) : false;
      return {
        beforeContact,
        duringContact,
        clickPrevented,
        overlayCount: document.querySelectorAll(".builder-flavor-flip-card").length
      };
    });
    expect(uninterruptedMotion.duringContact).not.toBe(uninterruptedMotion.beforeContact);
    expect(uninterruptedMotion.clickPrevented).toBe(true);
    expect(uninterruptedMotion.overlayCount).toBe(0);
    await expectRestingIndex(track, item.card, expectedIndex);

    const inertiaOnly = await dispatchWheelTimeline(track, [
      { deltaX: 90, waitAfter: 8 },
      { deltaX: 72, waitAfter: 8 },
      { deltaX: 58, waitAfter: 8 },
      { deltaX: 46, waitAfter: 8 },
      { deltaX: 36, waitAfter: 8 },
      { deltaX: 28, waitAfter: 8 },
      { deltaX: 20, waitAfter: 8 },
      { deltaX: 14, waitAfter: 8 },
      { deltaX: 10 }
    ]);
    expect(inertiaOnly[0].state).toBe("settling");
    expect(inertiaOnly.every(sample => sample.prevented && sample.scrollLeft === 0)).toBe(true);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.waitForTimeout(300);
    await expectRestingIndex(track, item.card, expectedIndex);

    // A long physical Mac-style gesture can accelerate in several waves before
    // decaying. That complete event train is still one gesture and one card.
    const macLongGesture = await dispatchWheelTimeline(track, [
      56, 66, 126, 120, 134, 145, 139, 142, 152, 126, 208, 67, 135, 127, 58
    ].map((deltaX, index, values) => ({
      deltaX,
      waitAfter: index === values.length - 1 ? 0 : 17
    })));
    expect(macLongGesture[0].state).toBe("settling");
    expect(macLongGesture.every(sample => sample.prevented && sample.scrollLeft === 0)).toBe(true);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.waitForTimeout(300);
    await expectRestingIndex(track, item.card, expectedIndex);

    const inertialBounce = await dispatchWheelTimeline(track, [
      { deltaX: 72, waitAfter: 8 },
      { deltaX: 28, waitAfter: 64 },
      { deltaX: 40, waitAfter: 8 },
      { deltaX: 20, waitAfter: 8 },
      { deltaX: 10 }
    ]);
    expect(inertialBounce[0].state).toBe("settling");
    expect(inertialBounce.every(sample => sample.prevented)).toBe(true);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.waitForTimeout(300);
    await expectRestingIndex(track, item.card, expectedIndex);

    const renewedImpulses = await dispatchWheelTimeline(track, [
      { deltaX: 72, waitAfter: 8 },
      { deltaX: 28, waitAfter: 64 },
      { deltaX: 76, waitAfter: 8 },
      { deltaX: 28 }
    ]);
    expect(renewedImpulses[0].state).toBe("settling");
    expect(renewedImpulses[1].state).toBe("settling");
    expect(renewedImpulses.every(sample => sample.prevented)).toBe(true);
    expectedIndex = modulo(expectedIndex + 2, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.waitForTimeout(300);
    await expectRestingIndex(track, item.card, expectedIndex);

    const reversedImpulse = await dispatchWheelTimeline(track, [
      { deltaX: 72, waitAfter: 32 },
      { deltaX: -72 }
    ]);
    expect(reversedImpulse[0].state).toBe("settling");
    expect(reversedImpulse.every(sample => sample.prevented)).toBe(true);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.waitForTimeout(300);
    await expectRestingIndex(track, item.card, expectedIndex);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    await expectRestingIndex(track, item.card, expectedIndex);

    const wheelCount = 13;
    await cards.nth(expectedIndex).focus();
    const wheelBurst = await dispatchWheelBurst(track, 1, wheelCount);
    expect(wheelBurst.results.every(result => result.prevented && result.scrollLeft === 0)).toBe(true);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await expect(cards.nth(expectedIndex)).toBeFocused();
    const reverseWheelBurst = await dispatchWheelBurst(track, -1, wheelCount);
    expect(reverseWheelBurst.results.every(result => result.prevented && result.scrollLeft === 0)).toBe(true);
    expectedIndex = modulo(expectedIndex - 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    const shortWheelGesture = await dispatchWheelBurst(track, 1, 1, .08);
    expect(shortWheelGesture.results.every(result => result.prevented && result.scrollLeft === 0)).toBe(true);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await dispatchWheelBurst(track, -1, 1, .08);
    expectedIndex = modulo(expectedIndex - 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    const verticalWheel = await track.evaluate(element => {
      const before = element.dataset.galleryIndex;
      const event = new WheelEvent("wheel", {
        deltaX: 0,
        deltaY: 180,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        bubbles: true,
        cancelable: true
      });
      return {
        propagated: element.dispatchEvent(event),
        before,
        after: element.dataset.galleryIndex
      };
    });
    expect(verticalWheel.propagated).toBe(true);
    expect(verticalWheel.after).toBe(verticalWheel.before);

    const diagonalWheel = await track.evaluate(element => {
      const before = element.dataset.galleryIndex;
      const event = new WheelEvent("wheel", {
        deltaX: 110,
        deltaY: 100,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        bubbles: true,
        cancelable: true
      });
      return {
        propagated: element.dispatchEvent(event),
        before,
        after: element.dataset.galleryIndex
      };
    });
    expect(diagonalWheel.propagated).toBe(true);
    expect(diagonalWheel.after).toBe(diagonalWheel.before);

    const pinchWheel = await track.evaluate(element => {
      const before = element.dataset.galleryIndex;
      const event = new WheelEvent("wheel", {
        deltaX: 120,
        deltaY: 0,
        ctrlKey: true,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        bubbles: true,
        cancelable: true
      });
      return {
        propagated: element.dispatchEvent(event),
        before,
        after: element.dataset.galleryIndex
      };
    });
    expect(pinchWheel.propagated).toBe(true);
    await page.waitForTimeout(140);
    expect(pinchWheel.after).toBe(pinchWheel.before);
    await expectRestingIndex(track, item.card, expectedIndex);

    // A keyboard command between two trackpad gestures keeps all three
    // deliberate steps without reusing a stale wheel-session origin.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    current = cards.nth(expectedIndex);
    await current.focus();
    await dispatchWheelBurst(track, 1);
    await current.press("ArrowRight");
    await dispatchWheelBurst(track, 1);
    expectedIndex = modulo(expectedIndex + 3, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);
    await page.emulateMedia({ reducedMotion: "reduce" });

    await page.waitForTimeout(520);
    current = cards.nth(expectedIndex);
    const expectedFlavor = (await current.getAttribute("data-flavor")
      || (await current.locator("span").textContent())?.replace(/\s·\sPre-Order\s*$/i, "").trim()
      || "");
    expect(expectedFlavor).toBeTruthy();
    const overlay = page.locator(".builder-flavor-flip-card");

    await current.click();
    await expect(overlay).toHaveAttribute("data-flavor", expectedFlavor);
    await expect(current).toHaveAttribute("aria-expanded", "true");
    await overlay.locator(".builder-flavor-expanded-media").click({ position: { x: 120, y: 120 } });
    await expect(overlay).toHaveCount(0);
    await expect(current).toHaveAttribute("aria-expanded", "false");

    await current.focus();
    await current.press("Enter");
    await expect(overlay).toHaveAttribute("data-flavor", expectedFlavor);
    await expect(current).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0);
    await expect(current).toHaveAttribute("aria-expanded", "false");
    await expectRestingIndex(track, item.card, expectedIndex);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    const rapidStart = expectedIndex;
    const forwardBurst = await dispatchRapidBurst(track, item.card, "forward", 12);
    expect(forwardBurst.states.every(state => state === "settling")).toBe(true);
    expect(forwardBurst.scrollPositions.every(position => position === 0)).toBe(true);
    expect(new Set(forwardBurst.signatures).size).toBe(12);
    expectedIndex = modulo(rapidStart + 12, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    const reverseBurst = await dispatchRapidBurst(track, item.card, "reverse", 12);
    expect(reverseBurst.states.every(state => state === "settling")).toBe(true);
    expect(reverseBurst.scrollPositions.every(position => position === 0)).toBe(true);
    expect(new Set(reverseBurst.signatures).size).toBe(12);
    expectedIndex = modulo(expectedIndex - 12, cardCount);
    expect(expectedIndex).toBe(rapidStart);
    await expectRestingIndex(track, item.card, expectedIndex);

    const cancelledDrag = await track.evaluate((element, pointerId) => {
      const box = element.getBoundingClientRect();
      const y = box.top + (box.height * .5);
      const startX = box.left + (box.width * .72);
      const movedX = box.left + (box.width * .08);
      const options = (type, x, buttons) => ({
        pointerId,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons,
        bubbles: true,
        cancelable: true
      });
      element.dispatchEvent(new PointerEvent("pointerdown", options("pointerdown", startX, 1)));
      element.dispatchEvent(new PointerEvent("pointermove", options("pointermove", movedX, 1)));
      element.dispatchEvent(new PointerEvent("pointercancel", options("pointercancel", movedX, 0)));
      return { state: element.dataset.galleryState, scrollLeft: element.scrollLeft };
    }, nextPointerId++);
    expect(cancelledDrag.state).toBe("settling");
    expect(cancelledDrag.scrollLeft).toBe(0);
    await expectRestingIndex(track, item.card, expectedIndex);

    const blurRecovery = await track.evaluate((element, pointerId) => {
      const box = element.getBoundingClientRect();
      const y = box.top + (box.height * .5);
      const startX = box.left + (box.width * .82);
      const movedX = box.left + (box.width * .18);
      const options = (x, buttons) => ({
        pointerId,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons,
        bubbles: true,
        cancelable: true
      });
      element.dispatchEvent(new PointerEvent("pointerdown", options(startX, 1)));
      element.dispatchEvent(new PointerEvent("pointermove", options(movedX, 1)));
      window.dispatchEvent(new Event("blur"));
      return { state: element.dataset.galleryState, scrollLeft: element.scrollLeft };
    }, nextPointerId++);
    expect(blurRecovery.state).toBe("idle");
    expect(blurRecovery.scrollLeft).toBe(0);
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await expectRestingIndex(track, item.card, expectedIndex);

    const beforeReducedSwitch = await dispatchGesture(track, item.card, "forward");
    expect(beforeReducedSwitch.before).toBe(expectedIndex);
    expect(beforeReducedSwitch.state).toBe("settling");
    expectedIndex = modulo(expectedIndex + 1, cardCount);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectRestingIndex(track, item.card, expectedIndex);
  }
});

test("el catálogo separa visualmente cada familia de productos", async ({ page }) => {
  await openPreview(page);
  const groups = page.locator(".catalog-group:not([hidden])");
  await expect(groups.locator(".catalog-group-heading h3")).toHaveText([
    "Tortas",
    "Fonkies",
    "Bombones",
    "Salados",
    "Bebidas",
    "Bottega"
  ]);
  await expect(groups.locator(".catalog-group-line")).toHaveCount(6);
  await expect(groups.first().locator(".catalog-group-heading")).toHaveCSS("color", "rgb(184, 205, 105)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("las reseñas reales avanzan automáticamente hacia la izquierda", async ({ page }) => {
  await openPreview(page);
  const carousel = page.locator(".testimonials-carousel");
  const track = page.locator(".testimonials-track");
  const invitation = page.locator(".review-invitation");
  await expect(carousel).toHaveAttribute("aria-roledescription", "carrusel");
  await expect(carousel).toHaveAttribute("aria-label", "Reseñas de clientes");
  await expect(track.locator(".quote")).toHaveCount(7);
  await expect(page.locator(".testimonial-dot")).toHaveCount(6);
  const reviewTargets = await page.locator(".testimonial-dot").evaluateAll(dots => dots.map(dot => {
    const box = dot.getBoundingClientRect();
    return {width:box.width,height:box.height};
  }));
  expect(reviewTargets.every(target => target.width >= 24 && target.height >= 24)).toBe(true);
  await expect(track.locator(".review-source")).toHaveCount(7);
  await expect(page.locator(".testimonials .demo-note")).toHaveCount(0);
  await expect(track.locator("blockquote").nth(1)).toContainText("¡Qué delicia todo!");
  await expect(track.locator("blockquote").nth(4)).toContainText("¡Estos panzerotti");
  await expect(track.locator("blockquote").nth(5)).toContainText("le encantaron");
  await expect(invitation).toHaveCSS("background-color", "rgb(234, 213, 237)");
  await expect(invitation.locator("p")).toHaveCSS("color", "rgb(79, 22, 81)");
  await expect(invitation.locator(".btn")).toHaveCSS("background-color", "rgb(110, 35, 111)");
  await expect(invitation.locator(".btn")).toHaveCSS("color", "rgb(255, 255, 255)");
  const initialTransform = await track.evaluate(element => getComputedStyle(element).transform);
  await page.waitForTimeout(4200);
  await expect.poll(() => track.evaluate(element => getComputedStyle(element).transform)).not.toBe(initialTransform);
  await expect(page.locator(".testimonial-dot").nth(1)).toHaveClass(/active/);
  await page.setViewportSize({ width: 390, height: 844 });
  const sectionGaps = await page.evaluate(() => {
    const locationCard = document.querySelector("#ubicacion .location-card").getBoundingClientRect();
    const reviewHeading = document.querySelector("#resenas .section-head").getBoundingClientRect();
    const reviewCarousel = document.querySelector("#resenas .testimonials-carousel").getBoundingClientRect();
    const reviewDots = document.querySelector("#resenas .testimonial-dots").getBoundingClientRect();
    const reviewInvitation = document.querySelector("#resenas .review-invitation").getBoundingClientRect();
    const finalContent = document.querySelector(".final-inner").getBoundingClientRect();
    const footerDivider = getComputedStyle(document.querySelector("main + footer"), "::before");
    return {
      locationToReviews: reviewHeading.top - locationCard.bottom,
      carouselBeforeInvitation: reviewCarousel.bottom <= reviewInvitation.top,
      dotsBeforeInvitation: reviewDots.bottom < reviewInvitation.top,
      reviewsToFinal: finalContent.top - reviewInvitation.bottom,
      footerDividerColor: footerDivider.backgroundColor,
      footerDividerHeight: footerDivider.height
    };
  });
  expect(sectionGaps.locationToReviews).toBeGreaterThanOrEqual(0);
  expect(sectionGaps.locationToReviews).toBeLessThan(70);
  expect(sectionGaps.carouselBeforeInvitation).toBe(true);
  expect(sectionGaps.dotsBeforeInvitation).toBe(true);
  expect(sectionGaps.reviewsToFinal).toBeGreaterThanOrEqual(0);
  expect(sectionGaps.reviewsToFinal).toBeLessThan(80);
  expect(sectionGaps.footerDividerColor).toBe("rgba(217, 174, 220, 0.22)");
  expect(sectionGaps.footerDividerHeight).toBe("1px");
  await expect(page.locator("main + footer")).toHaveCSS("position", "relative");

  for (const layoutCase of [
    { width: 640, height: 900, direction: "column" },
    { width: 641, height: 900, direction: "row" },
    { width: 1366, height: 900, direction: "row" }
  ]) {
    await page.setViewportSize({ width: layoutCase.width, height: layoutCase.height });
    const layout = await page.evaluate(() => {
      const carousel = document.querySelector("#resenas .testimonials-carousel").getBoundingClientRect();
      const dots = document.querySelector("#resenas .testimonial-dots").getBoundingClientRect();
      const invitation = document.querySelector("#resenas .review-invitation");
      const invitationRect = invitation.getBoundingClientRect();
      return {
        carouselBeforeInvitation: carousel.bottom <= invitationRect.top,
        dotsBeforeInvitation: dots.bottom < invitationRect.top,
        direction: getComputedStyle(invitation).flexDirection,
        noHorizontalOverflow: document.documentElement.scrollWidth <= innerWidth
      };
    });
    expect(layout.carouselBeforeInvitation).toBe(true);
    expect(layout.dotsBeforeInvitation).toBe(true);
    expect(layout.direction).toBe(layoutCase.direction);
    expect(layout.noHorizontalOverflow).toBe(true);
  }
});

test("el carrito usa fondo lila y el checkout toma los sabores automáticamente", async ({ page }, testInfo) => {
  await openPreview(page);
  await page.locator("#cartButton").click();
  await expect(page.locator(".empty-icon")).toHaveCount(0);
  await expect(page.locator(".empty")).not.toContainText("🧁");
  const drawerBackground = await page.locator("#drawer").evaluate(element => getComputedStyle(element).backgroundImage);
  expect(drawerBackground).toContain("linear-gradient");
  await page.locator("#closeCart").click();
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const firstPlus = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await firstPlus.click();
  await page.locator("#addFonkieBox").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-choices")).toContainText("4 Chips de Chocolate Oscuro");
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#requestedTime, #productChoicesGroup, #productChoices")).toHaveCount(0);
  await expect(page.locator(".allergy-panel")).not.toHaveCSS("background-color", "rgb(23, 18, 23)");
  await page.locator("#customerName").fill("Andrea Pérez");
  await page.locator("#customerPhone").fill("0412 000 0000");
  const minimumDate = await page.locator("#requestedDate").getAttribute("min");
  await page.locator("#requestedDate").fill(minimumDate);
  await page.locator("#paymentMethod").selectOption({ label: "Pago Móvil" });
  await page.locator('input[name="hasAllergies"][value="no"]').check();
  await page.screenshot({ path: testInfo.outputPath("checkout-lila-movil.png"), fullPage: false });
  await page.locator('#checkoutForm button[type="submit"]').click();
  const message = await page.evaluate(() => window.__copiedOrder);
  expect(message).toContain("Sabores: 4 Chips de Chocolate Oscuro");
  expect(message).not.toContain("Franja horaria solicitada");
  expect(message).not.toContain("Sabores elegidos:");
});

test("catálogo incluye productos confirmados y fotos profesionales", async ({ page }) => {
  await openPreview(page);
  await expect(page.getByRole("button", { name: "Foncake · Tortas completas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fonkies · Galletas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fomb · Bombones" })).toBeVisible();
  await expect(page.locator('[data-product-id="ballerine"]')).toContainText("12,00");
  await expect(page.locator('[data-product-id="crumbl-blueberry"]')).toContainText("45,00");
  await expect(page.locator('[data-product-id="brownie-fit"]')).toContainText("38,00");
  await expect(page.locator('[data-product-id="brownie-fit"]')).toContainText("sal Maldon");
  await expect(page.locator('[data-product-id="brownie-fit"]')).toContainText("harina de yuca (5 %)");
  await expect(page.locator('[data-product-id="mini-cake"]')).toContainText("Base vainilla: harina de almendra");
  await expect(page.locator('[data-product-id="mini-cake"]')).toContainText("Base chocolate: los mismos ingredientes más cacao");
  await page.getByRole("button", { name: "Bebida" }).click();
  await expect(page.locator('[data-product-id="agua-minalba-600"]')).toContainText("355 ML");
  await expect(page.locator('[data-product-id="san-pellegrino"]')).toContainText("7,00");
  await expect(page.locator('[data-product-id="san-pellegrino"] img')).toHaveAttribute("src", "assets/beverage-sanpellegrino-fontana-pro.jpg");
  await expect(page.locator('[data-product-id="agua-gasificada-minalba"] img')).toHaveAttribute("src", "assets/beverage-minalba-limon-fontana-pro.jpg");
  await expect(page.locator('[data-product-id="tevia-durazno"]')).toContainText("REF 4,00");
  await expect(page.locator('[data-product-id="tevia-durazno"]')).toContainText("360 ML");
  await page.getByRole("button", { name: "Stock de hoy" }).click();
  await expect(page.locator('[data-product-id="agua-minalba-600"]')).toBeVisible();
  await page.getByRole("button", { name: "Salado" }).click();
  await expect(page.locator('[data-product-id="nuggets-rora"] img')).toHaveAttribute("src", "assets/nuggets-rora-fontana-pro.jpg");
});

test("los productos empacados de Bottega no ofrecen retirar ingredientes", async ({ page }) => {
  await openPreview(page);
  const product = await page.evaluate(() => {
    const selected = window.FONTANA_CONFIG.dynamicCatalog.find(item => item.category === "bottega");
    if (!selected) return null;
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id: selected.id,
      productId: selected.id,
      category: selected.category,
      name: selected.name,
      price: selected.price,
      image: selected.image,
      ingredients: selected.ingredients,
      inventory: { kind:"product", productId:selected.id, size:"", variant:"", preorder:false },
      qty: 1
    }]));
    return {id:selected.id, name:selected.name};
  });
  expect(product).not.toBeNull();

  await page.reload();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item")).toContainText(product.name);
  await page.locator("#continueCheckout").click();
  await page.locator('input[name="hasAllergies"][value="yes"]').check();

  await expect(page.locator("#allergyItemNotes")).toBeHidden();
  await expect(page.locator(".item-allergy-field")).toHaveCount(0);
  await expect(page.locator("#allergyItemNotes")).not.toContainText(product.name);
  await expect(page.locator("#checkoutForm")).not.toContainText("¿Qué ingrediente deseas retirar o evitar?");
});

test("Bottega conserva sus 11 productos a REF 10 y no promete stock sin inventario real", async ({ page }) => {
  await openPreview(page);
  const configuredProducts = await page.evaluate(() => window.FONTANA_CONFIG.dynamicCatalog
    .filter(product => product.category === "bottega")
    .map(product => ({
      id: product.id,
      brand: product.brand,
      image: product.image,
      description: product.description,
      ingredients: product.ingredients,
      price: product.price,
      glutenFree: product.glutenFree,
      sugarFree: product.sugarFree,
      lactoseFree: product.lactoseFree,
      eggFree: product.eggFree
    })));
  expect(configuredProducts).toHaveLength(expectedBottegaProducts.length);

  for (const expectedProduct of expectedBottegaProducts) {
    const configured = configuredProducts.find(product => product.id === expectedProduct.id);
    expect(configured, expectedProduct.id).toBeTruthy();
    expect(configured.image).toBe(expectedProduct.image);
    expect(configured.description).toBe(expectedProduct.description);
    expect(configured.ingredients).toBe(expectedProduct.ingredients);
    expect(configured.brand || "").toBe(expectedProduct.brand);
    expect(configured.price).toBe(10);

    const expectedFlags = {
      glutenFree: expectedProduct.seals.includes("Sin gluten"),
      sugarFree: expectedProduct.seals.includes("Sin azúcar"),
      lactoseFree: expectedProduct.seals.includes("Sin lactosa"),
      eggFree: expectedProduct.seals.includes("Sin huevo")
    };
    expect(configured).toMatchObject(expectedFlags);
  }

  await page.getByRole("button", { name: "Bottega", exact: true }).click();
  const group = page.locator('.catalog-group[data-catalog-group="bottega"]');
  const cards = group.locator('.product[data-category="bottega"]');
  await expect(group).toBeVisible();
  await expect(cards).toHaveCount(expectedBottegaProducts.length);

  for (const expectedProduct of expectedBottegaProducts) {
    const card = group.locator(`[data-product-id="${expectedProduct.id}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator(".price").first()).toHaveText("REF 10,00");
    await expect(card.locator(".diet")).not.toBeEmpty();
    await expect(card.locator(".add")).toBeVisible();
    await expect(card.locator(".product-quote")).toHaveCount(0);
    await expect(card).not.toContainText("ENTREGA INMEDIATA");
    await expect(card).not.toContainText("STOCK DE HOY");
    await expect(card.locator(".product-media img").first()).toHaveAttribute("src", expectedProduct.image);
    await expect(card.locator(".product-dietary-seal span")).toHaveText(expectedProduct.seals);
  }
});

test("Bottega habilita compra, agotado y pre-order solo según el inventario administrado", async ({ page }) => {
  await openPreview(page);
  const ids = expectedBottegaProducts.slice(0, 4).map(product => product.id);
  await page.evaluate(productIds => {
    const products = window.FONTANA_CONFIG.dynamicCatalog.map(product => {
      if (product.id === productIds[0]) return {...product, stockTracked:true, status:"available", allowPreorder:false};
      if (product.id === productIds[1]) return {...product, stockTracked:true, status:"sold-out", allowPreorder:false};
      if (product.id === productIds[2]) return {...product, stockTracked:true, status:"sold-out", allowPreorder:true};
      if (product.id === productIds[3]) return {...product, stockTracked:false, status:"available", allowPreorder:false};
      return product;
    });
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version:2,
      settings:{productionWithElectricity:true,stockTodayOpen:true},
      operations:{verified:true,electricityEnabled:true},
      products
    }));
  }, ids);
  await page.reload();
  await page.getByRole("button", { name:"Bottega", exact:true }).click();

  const group = page.locator('.catalog-group[data-catalog-group="bottega"]');
  const immediate = group.locator(`[data-product-id="${ids[0]}"]`);
  const unavailable = group.locator(`[data-product-id="${ids[1]}"]`);
  const preorder = group.locator(`[data-product-id="${ids[2]}"]`);
  const pending = group.locator(`[data-product-id="${ids[3]}"]`);

  await expect(immediate.locator(".price").first()).toHaveText("REF 10,00");
  await expect(immediate).toContainText("DISPONIBLE HOY");
  await expect(immediate.locator(".add")).toBeVisible();
  await immediate.locator(".add").click();
  await expect.poll(() => page.evaluate(productId => {
    const cart = JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]");
    return cart.find(item => item.inventory?.productId === productId)?.inventory?.availability;
  }, ids[0])).toBe("immediate");

  await expect(unavailable).toContainText("AGOTADO");
  await expect(unavailable).toHaveClass(/product-sold-out/);
  await expect(unavailable).toHaveCSS("opacity", "0.66");
  await expect(unavailable.locator(".add")).toHaveCount(0);
  await expect(unavailable).not.toContainText("PREORDENAR");

  await expect(preorder).toContainText("PREORDENAR · 2 DÍAS");
  await expect(preorder).not.toHaveClass(/product-sold-out/);
  await expect(preorder).toHaveCSS("opacity", "1");
  await expect(preorder.locator(".add")).toHaveText("PREORDENAR");
  await page.setViewportSize({width:320,height:568});
  await openProductCard(page, unavailable);
  await expect(unavailable.locator(".product-expanded-media img")).not.toHaveCSS("filter", "none");
  await closeProductCard(page);
  await preorder.scrollIntoViewIfNeeded();
  const preorderFit = await preorder.evaluate(element => {
    const footer = element.querySelector(".product-front .product-footer"), outer = footer.getBoundingClientRect();
    const descendants = [...footer.querySelectorAll("*")].filter(node => { const style = getComputedStyle(node), box = node.getBoundingClientRect(); return style.display !== "none" && box.width > 0 && box.height > 0; });
    const controls = descendants.filter(node => node.matches(".diet,.product-minus,.product-menu-qty,.add"));
    const overlaps = [];
    controls.forEach((node, index) => controls.slice(index + 1).forEach(other => {
      const a = node.getBoundingClientRect(), b = other.getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${node.className}|${other.className}`);
    }));
    return {
      overflow:[footer, ...descendants].filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map(node => node.className || node.tagName),
      outside:descendants.filter(node => { const box = node.getBoundingClientRect(); return box.left < outer.left - 1 || box.right > outer.right + 1 || box.top < outer.top - 1 || box.bottom > outer.bottom + 1; }).map(node => node.className),
      overlaps,
      pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    };
  });
  expect(preorderFit).toEqual({overflow:[],outside:[],overlaps:[],pageOverflow:0});

  await expect(pending).toContainText("500 ML");
  await expect(pending.locator(".add")).toBeVisible();
  await expect(pending).not.toContainText("ENTREGA INMEDIATA");

  const immediateName = (await immediate.locator("h3").textContent()).trim();
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  await expect(page.locator(".checkout-preparation-row.same-day")).toContainText(immediateName);
  await expect(page.locator(".checkout-preparation-row.pending")).toHaveCount(0);
});

test("el carrito Bottega reconcilia la disponibilidad vigente antes del checkout", async ({ page }) => {
  await openPreview(page);
  const seeded = await page.evaluate(productIds => {
    const productsById = new Map(window.FONTANA_CONFIG.dynamicCatalog.map(product => [product.id, product]));
    const initialAvailability = ["immediate", "pending", "immediate", "preorder"];
    const products = window.FONTANA_CONFIG.dynamicCatalog.map(product => {
      const index = productIds.indexOf(product.id);
      if (index < 0) return product;
      const next = {
        ...product,
        status:index === 3 ? "sold-out" : "available",
        stockTracked:index !== 1,
        allowPreorder:index === 3
      };
      delete next.stockQuantity;
      return next;
    });
    const cart = productIds.map((id, index) => {
      const product = productsById.get(id);
      const availability = initialAvailability[index];
      const labels = {
        immediate:"ENTREGA INMEDIATA",
        pending:"DISPONIBILIDAD POR CONFIRMAR",
        preorder:"PRE-ORDER"
      };
      return {
        id:`${id}-guardado`,
        productId:id,
        category:"bottega",
        name:product.name,
        price:product.price,
        image:product.image,
        choices:labels[availability],
        inventory:{
          kind:"product",
          productId:id,
          size:"",
          variant:"",
          preorder:availability === "preorder",
          availability
        },
        qty:1
      };
    });
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version:2,
      settings:{productionWithElectricity:true,stockTodayOpen:true},
      operations:{verified:true,electricityEnabled:true},
      products
    }));
    localStorage.setItem("fontana-cart-v1", JSON.stringify(cart));
    return cart.map(item => ({id:item.productId,name:item.name}));
  }, expectedBottegaProducts.slice(0, 4).map(product => product.id));
  await page.reload();
  await expect(page.locator("#cartCount")).toHaveText("4");

  await page.evaluate(productIds => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    state.products = state.products.map(product => {
      const index = productIds.indexOf(product.id);
      if (index < 0) return product;
      const next = {
        ...product,
        status:index >= 2 ? "sold-out" : "available",
        stockTracked:index !== 0,
        allowPreorder:index === 2
      };
      delete next.stockQuantity;
      return next;
    });
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify(state));
  }, seeded.map(item => item.id));

  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item")).toHaveCount(4);
  await page.locator("#continueCheckout").click();

  const reconciled = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")
    .map(item => ({
      productId:item.inventory?.productId,
      availability:item.inventory?.availability,
      preorder:item.inventory?.preorder,
      choices:item.choices
    })));
  expect(reconciled).toEqual([
    {productId:seeded[0].id,availability:"immediate",preorder:false,choices:"ENTREGA INMEDIATA"},
    {productId:seeded[1].id,availability:"immediate",preorder:false,choices:"ENTREGA INMEDIATA"},
    {productId:seeded[2].id,availability:"preorder",preorder:true,choices:"PRE-ORDER"},
    {productId:seeded[3].id,availability:"unavailable",preorder:false,choices:"AGOTADO"}
  ]);
  for (const expected of reconciled) {
    const item = page.locator(".cart-item").filter({ hasText:seeded.find(product => product.id === expected.productId).name });
    await expect(item.locator(".cart-choices")).toHaveText(expected.choices);
  }
  await expect(page.locator("#checkoutForm")).toBeHidden();
  await expect(page.locator("#drawerStatus")).toContainText("temporalmente no disponible");
  await expect(page.locator("#continueCheckout")).toBeDisabled();
  await expect(page.locator("#drawer")).not.toContainText("2 días");
});

test("un carrito antiguo de torta adopta precio y preorden actuales del panel", async ({ page }) => {
  const currentProduct = {
    id:"pistacho",
    category:"cakes",
    name:"Torta de Pistacho & Frambuesa",
    price:59,
    image:"assets/pistachio-raspberry-fontana-v2.jpg",
    description:"Torta de pistacho y frambuesa.",
    ingredients:"Harina de almendra, pistacho y frambuesa.",
    weight:"1 KG",
    availabilityMode:"preorder",
    status:"sold-out",
    allowPreorder:true,
    immediate:false,
    minimumBusinessDays:2,
    visible:true
  };
  await page.addInitScript(product => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version:2,
      settings:{productionWithElectricity:true,stockTodayOpen:true},
      operations:{verified:true,electricityEnabled:true},
      products:[product],
      builders:{}
    }));
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id:"pistacho",
      productId:"pistacho",
      category:"cakes",
      name:"Torta de Pistacho y Frambuesa",
      price:60,
      image:product.image,
      ingredients:product.ingredients,
      inventory:{kind:"product",productId:"pistacho",size:"",variant:"",preorder:false,availability:"pending"},
      qty:1
    }]));
  }, currentProduct);

  await page.goto("/");
  await expect(page.locator("#cartCount")).toHaveText("1");
  const reconciled = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]")[0]);
  expect(reconciled).toMatchObject({
    id:"catalog-pistacho",
    productId:"pistacho",
    name:"Torta de Pistacho & Frambuesa",
    price:59,
    choices:"PRE-ORDER · 2 días",
    inventory:{
      kind:"product",
      productId:"pistacho",
      preorder:true,
      availability:"preorder",
      minimumBusinessDays:2
    },
    qty:1
  });

  await page.locator("#cartButton").click();
  const item = page.locator(".cart-item").filter({ hasText:"Torta de Pistacho & Frambuesa" });
  await expect(item).toContainText("REF 59,00");
  await expect(item.locator(".cart-choices")).toHaveText("PRE-ORDER · 2 días");
  await expect(page.locator("#continueCheckout")).toBeEnabled();
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeVisible();
  await expect(page.locator(".checkout-preparation-row.prepared")).toContainText("Torta de Pistacho & Frambuesa");
});

test("el carrito no sustituye opciones eliminadas ni convierte cotizaciones en precio cero", async ({ page }) => {
  const products = [
    {
      id:"raviolis",
      category:"salado",
      name:"Raviolis",
      price:15,
      image:"assets/ravioli-fontana-pro.jpg",
      ingredients:"Harina de arroz y huevo.",
      availabilityMode:"available",
      status:"available",
      immediate:true,
      visible:true,
      sizes:[],
      variants:[]
    },
    {
      id:"torta-personalizada",
      category:"cakes",
      name:"Torta completa personalizada",
      price:null,
      image:"assets/torta-personalizada-fontana-pro-v2.jpg",
      ingredients:"",
      availabilityMode:"preorder",
      status:"sold-out",
      allowPreorder:true,
      minimumBusinessDays:2,
      visible:true,
      sizes:[{name:"Pequeña",price:30,status:"available"}]
    }
  ];
  await page.addInitScript(catalogProducts => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify({
      version:2,
      settings:{productionWithElectricity:true,stockTodayOpen:true},
      operations:{verified:true,electricityEnabled:true},
      products:catalogProducts,
      builders:{}
    }));
    localStorage.setItem("fontana-cart-v1", JSON.stringify([
      {
        id:"catalog-raviolis-300-g-carne",
        productId:"raviolis",
        category:"salado",
        name:"Raviolis",
        price:20,
        image:"assets/ravioli-fontana-pro.jpg",
        choices:"300 g · Carne",
        inventory:{kind:"product",productId:"raviolis",size:"300 g",variant:"Carne",preorder:false,availability:"immediate"},
        qty:1
      },
      {
        id:"catalog-torta-personalizada",
        productId:"torta-personalizada",
        category:"cakes",
        name:"Torta completa personalizada",
        price:60,
        image:"assets/torta-personalizada-fontana-pro-v2.jpg",
        ingredients:"Ingredientes anteriores.",
        inventory:{kind:"product",productId:"torta-personalizada",size:"Pequeña",variant:"",preorder:true,availability:"preorder"},
        qty:1
      }
    ]));
  }, products);

  await page.goto("/");
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]"));
  expect(cart).toHaveLength(2);
  expect(cart[0]).toMatchObject({
    price:20,
    choices:"300 g · Carne · AGOTADO",
    inventory:{size:"300 g",variant:"Carne",preorder:false,availability:"unavailable"}
  });
  expect(cart[1]).toMatchObject({
    price:null,
    ingredients:"",
    choices:"Pequeña · AGOTADO",
    inventory:{preorder:false,availability:"unavailable"}
  });

  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item-unavailable")).toHaveCount(2);
  await expect(page.locator(".cart-item").nth(0)).toContainText("REF 20,00");
  await expect(page.locator(".cart-item").nth(1)).toContainText("Cotizar");
  await expect(page.locator("#continueCheckout")).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("las 11 tarjetas Bottega contienen toda su información en compacto y expandido", async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion:"reduce" });
  await stubNonessentialImages(page);
  const viewports = [
    { width:320, height:568 },
    { width:360, height:640 },
    { width:375, height:667 },
    { width:568, height:320 },
    { width:390, height:844 },
    { width:640, height:844 },
    { width:667, height:375 },
    { width:641, height:800 },
    { width:768, height:1024 },
    { width:844, height:390 },
    { width:959, height:768 },
    { width:960, height:768 },
    { width:1024, height:768 },
    { width:1366, height:600 },
    { width:1366, height:900 }
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    await expect(page.locator('[data-product-id="bottega-de-cecco-tortiglioni"]'))
      .toHaveClass(/product-flip-ready/, { timeout:30_000 });
    await page.getByRole("button", { name: "Bottega", exact: true }).click();
    const group = page.locator('.catalog-group[data-catalog-group="bottega"]');
    const grid = group.locator(".catalog-group-grid");
    const cards = page.locator('.catalog-group[data-catalog-group="bottega"] .product[data-category="bottega"]');
    await expect(cards).toHaveCount(expectedBottegaProducts.length);
    await page.evaluate(() => document.fonts?.ready);
    await expect(grid).not.toHaveClass(/product-height-syncing/);
    expect(await cards.evaluateAll(elements => elements.map(element => element.dataset.productId))).toEqual(
      expectedBottegaProducts.map(product => product.id)
    );

    for (const expectedProduct of expectedBottegaProducts) {
      const card = group.locator(`.product[data-category="bottega"][data-product-id="${expectedProduct.id}"]`);
      await card.scrollIntoViewIfNeeded();
      await expect.poll(() => card.locator(".product-front .product-media img").evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
      const compact = await card.evaluate(element => {
        const visible = node => node && getComputedStyle(node).display !== "none" && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0;
        const fits = (child, parent) => {
          const inner = child.getBoundingClientRect(), outer = parent.getBoundingClientRect();
          return inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
        };
        const overlaps = (left, right) => {
          const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
          return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        };
        const front = element.querySelector(".product-front"), inner = element.querySelector(".product-flip-inner");
        const body = front.querySelector(".product-body"), top = body.querySelector(".product-top"), footer = body.querySelector(".product-footer");
        const title = top.querySelector("h3"), price = top.querySelector(".price"), media = front.querySelector(".product-media"), image = media.querySelector("img");
        const bodyChildren = [...body.children].filter(visible), topChildren = [...top.children].filter(visible), footerChildren = [...footer.children].filter(visible);
        const measured = [element, inner, front, body, footer, ...footerChildren];
        return {
          overflow: measured.filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map(node => ({
            node:node.className || node.tagName,
            client:[node.clientWidth, node.clientHeight],
            scroll:[node.scrollWidth, node.scrollHeight]
          })),
          outsideBody: bodyChildren.filter(child => !fits(child, body)).map(child => child.className || child.tagName),
          outsideTop: topChildren.filter(child => !fits(child, top)).map(child => child.className || child.tagName),
          outsideFooter: footerChildren.filter(child => !fits(child, footer)).map(child => child.className || child.tagName),
          titlePriceOverlap: overlaps(title, price),
          footerOverlap: footerChildren.length > 1 && overlaps(footerChildren[0], footerChildren[1]),
          mediaSquare:Math.abs(media.getBoundingClientRect().width - media.getBoundingClientRect().height) <= 1,
          naturalImage:[image.naturalWidth, image.naturalHeight],
          image: { fit:getComputedStyle(image).objectFit, position:getComputedStyle(image).objectPosition, transform:getComputedStyle(image).transform },
          pageOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
        };
      });
      expect(compact, `${expectedProduct.id} compacta en ${viewport.width}x${viewport.height}`).toEqual({
        overflow:[], outsideBody:[], outsideTop:[], outsideFooter:[], titlePriceOverlap:false, footerOverlap:false,
        mediaSquare:true, naturalImage:[1200, 1200],
        image:{ fit:"contain", position:"50% 50%", transform:"none" }, pageOverflow:0
      });

      await openProductCard(page, card);
      await expect(card).toHaveClass(/product-expanded-open/);
      await expect(card).not.toHaveClass(/product-expanded-animating/);
      const safety = card.locator(".product-back .product-safety");
      const ingredientPanel = card.locator(".product-back .product-expanded-ingredients");
      await expect(safety).toBeHidden();
      await expect(ingredientPanel).toBeVisible();
      await expect(ingredientPanel).toContainText(expectedProduct.ingredients);
      const expandedBox = await card.boundingBox();
      expect(expandedBox.height, `${expectedProduct.id} queda dentro del alto útil en ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.height - 20 + 1);
      if (viewport.width >= 960) {
        expect(expandedBox.width, `${expectedProduct.id} usa un ancho compacto en escritorio`).toBeLessThanOrEqual(901);
      }

      const expanded = await card.evaluate((element, expectedIngredients) => {
        const visible = node => node && getComputedStyle(node).display !== "none" && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0;
        const fits = (child, parent) => {
          const inner = child.getBoundingClientRect(), outer = parent.getBoundingClientRect();
          return inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
        };
        const overlaps = (left, right) => {
          const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
          return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        };
        const back = element.querySelector(".product-back"), inner = element.querySelector(".product-flip-inner");
        const media = back.querySelector(".product-expanded-media"), body = back.querySelector(".product-expanded-body");
        const top = body.querySelector(".product-top"), footer = body.querySelector(".product-footer");
        const title = top.querySelector("h3"), price = top.querySelector(".price"), image = media.querySelector("img");
        const safety = body.querySelector(".product-safety"), ingredientPanel = body.querySelector(".product-expanded-ingredients");
        const ingredientSource = visible(ingredientPanel) ? ingredientPanel : safety;
        const bodyChildren = [...body.children].filter(visible), topChildren = [...top.children].filter(visible), footerChildren = [...footer.children].filter(visible);
        const ordered = bodyChildren.map(node => ({ node, box:node.getBoundingClientRect() })).sort((a, b) => a.box.top - b.box.top);
        const measured = [element, inner, back, media, body, footer, ingredientSource, ...footerChildren].filter(visible);
        const viewport = window.visualViewport || { offsetLeft:0, offsetTop:0, width:window.innerWidth, height:window.innerHeight };
        const cardBox = element.getBoundingClientRect();
        const mediaBox = media.getBoundingClientRect();
        const mediaRatio = mediaBox.width / mediaBox.height;
        const naturalRatio = image.naturalWidth / image.naturalHeight;
        const renderedWidth = mediaRatio > naturalRatio ? mediaBox.height * naturalRatio : mediaBox.width;
        const renderedHeight = mediaRatio > naturalRatio ? mediaBox.height : mediaBox.width / naturalRatio;
        return {
          insideViewport: cardBox.left >= viewport.offsetLeft - 1
            && cardBox.right <= viewport.offsetLeft + viewport.width + 1
            && cardBox.top >= viewport.offsetTop - 1
            && cardBox.bottom <= viewport.offsetTop + viewport.height + 1,
          overflow: measured.filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map(node => ({
            node:node.className || node.tagName,
            client:[node.clientWidth, node.clientHeight],
            scroll:[node.scrollWidth, node.scrollHeight]
          })),
          outsideCard: [back, media, body].filter(node => !fits(node, element)).map(node => node.className),
          outsideBody: bodyChildren.filter(child => !fits(child, body)).map(child => child.className || child.tagName),
          outsideTop: topChildren.filter(child => !fits(child, top)).map(child => child.className || child.tagName),
          outsideFooter: footerChildren.filter(child => !fits(child, footer)).map(child => child.className || child.tagName),
          blockOverlaps: ordered.slice(0, -1).filter((entry, index) => overlaps(entry.node, ordered[index + 1].node)).map(entry => entry.node.className || entry.node.tagName),
          titlePriceOverlap: overlaps(title, price),
          footerOverlap: footerChildren.length > 1 && overlaps(footerChildren[0], footerChildren[1]),
          ingredientsVisible: visible(ingredientSource) && ingredientSource.textContent.includes(expectedIngredients),
          layout:element.classList.contains("bottega-stack") ? "stack" : element.classList.contains("bottega-side") ? "side" : "missing",
          mediaSquare:Math.abs(mediaBox.width - mediaBox.height) <= 1,
          fullImageCentered:Math.abs(mediaBox.width - renderedWidth) <= 1 && Math.abs(mediaBox.height - renderedHeight) <= 1,
          naturalImage:[image.naturalWidth, image.naturalHeight],
          bodyOverflowY:getComputedStyle(body).overflowY,
          scrollPosition:{ bodyTop:body.scrollTop, bodyLeft:body.scrollLeft, cardTop:element.scrollTop, cardLeft:element.scrollLeft },
          image:{ fit:getComputedStyle(image).objectFit, position:getComputedStyle(image).objectPosition, transform:getComputedStyle(image).transform },
          pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
        };
      }, expectedProduct.ingredients);
      expect(expanded, `${expectedProduct.id} expandida en ${viewport.width}x${viewport.height}`).toEqual({
        insideViewport:true, overflow:[], outsideCard:[], outsideBody:[], outsideTop:[], outsideFooter:[], blockOverlaps:[],
        titlePriceOverlap:false, footerOverlap:false, ingredientsVisible:true, bodyOverflowY:"hidden",
        layout:viewport.width <= 640 && viewport.height > viewport.width ? "stack" : "side",
        mediaSquare:true, fullImageCentered:true, naturalImage:[1200, 1200],
        scrollPosition:{ bodyTop:0, bodyLeft:0, cardTop:0, cardLeft:0 },
        image:{ fit:"contain", position:"50% 50%", transform:"none" }, pageOverflow:0
      });

      await closeProductCard(page);
      await expect(card).not.toHaveClass(/product-expanded/);
    }
  }
});

test("Bottega móvil conserva la imagen completa durante la animación real", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion:"no-preference" });
  const viewports = [
    { width:375, height:667 },
    { width:390, height:844 },
    { width:430, height:932 }
  ];
  const productId = "bottega-de-cecco-penne-rigate";
  await stubNonessentialImages(page, ["assets/bottega/de-cecco-penne-rigate-fontana.jpg"]);

  const sampleMotion = async card => page.evaluate(async id => {
    const frames = [];
    const startedAt = performance.now();
    while (performance.now() - startedAt < 980) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const element = document.querySelector(`.product[data-product-id="${id}"]`);
      if (!element?.classList.contains("product-expanded")) continue;
      const media = element.querySelector(".product-expanded-media");
      const image = media?.querySelector("img");
      const back = element.querySelector(".product-back");
      const cardBox = element.getBoundingClientRect();
      const viewport = window.visualViewport || { offsetLeft:0, offsetTop:0, width:innerWidth, height:innerHeight };
      frames.push({
        backVisible:getComputedStyle(back).visibility === "visible",
        animating:element.classList.contains("product-expanded-animating"),
        insideViewport:cardBox.left >= viewport.offsetLeft - 1
          && cardBox.right <= viewport.offsetLeft + viewport.width + 1
          && cardBox.top >= viewport.offsetTop - 1
          && cardBox.bottom <= viewport.offsetTop + viewport.height + 1,
        mediaSquare:Math.abs(media.clientWidth - media.clientHeight) <= 1,
        image:{
          fit:getComputedStyle(image).objectFit,
          position:getComputedStyle(image).objectPosition,
          natural:[image.naturalWidth, image.naturalHeight]
        }
      });
    }
    return frames;
  }, productId);

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    await page.getByRole("button", { name:"Bottega", exact:true }).click();
    const card = page.locator(`.product[data-product-id="${productId}"]`);
    await expect(card).toHaveClass(/product-flip-ready/, { timeout:30_000 });
    await card.scrollIntoViewIfNeeded();
    const compactStyles = await card.evaluate(element => {
      const front = element.querySelector(".product-front");
      return {
        title:getComputedStyle(front.querySelector("h3")).fontSize,
        padding:getComputedStyle(front.querySelector(".product-body")).padding,
        seals:getComputedStyle(front.querySelector(".product-dietary-seals")).margin
      };
    });

    await card.locator(".product-media").first().click();
    const openingFrames = await sampleMotion(card);
    await expect(card).toHaveClass(/product-expanded-open/);
    await expect(card).not.toHaveClass(/product-expanded-animating/);
    const snapshotStyles = await card.evaluate(element => {
      const snapshot = element.querySelector(".product-front-snapshot");
      return {
        title:getComputedStyle(snapshot.querySelector("h3")).fontSize,
        padding:getComputedStyle(snapshot.querySelector(".product-body")).padding,
        seals:getComputedStyle(snapshot.querySelector(".product-dietary-seals")).margin
      };
    });
    expect(snapshotStyles, `el frente no salta en ${viewport.width}x${viewport.height}`).toEqual(compactStyles);
    const openingBackFrames = openingFrames.filter(frame => frame.backVisible);
    expect(openingBackFrames.length).toBeGreaterThan(4);
    expect(openingBackFrames.every(frame => frame.insideViewport && frame.mediaSquare
      && frame.image.fit === "contain" && frame.image.position === "50% 50%"
      && frame.image.natural[0] === 1200 && frame.image.natural[1] === 1200),
    `apertura completa en ${viewport.width}x${viewport.height}`).toBe(true);

    await card.locator(".product-expanded-media").click();
    const closingFrames = await sampleMotion(card);
    const closingBackFrames = closingFrames.filter(frame => frame.backVisible);
    expect(closingBackFrames.length).toBeGreaterThan(4);
    expect(closingBackFrames.every(frame => frame.insideViewport && frame.mediaSquare
      && frame.image.fit === "contain" && frame.image.position === "50% 50%"),
    `cierre completo en ${viewport.width}x${viewport.height}`).toBe(true);
    await expect(card).not.toHaveClass(/product-expanded/);
  }
});

test("la tarjeta Bottega abierta se reajusta al rotar sin perder contenido ni foco", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width:390, height:844 });
  await openPreview(page);
  const bottegaFilter = page.getByRole("button", { name:"Bottega", exact:true });
  await bottegaFilter.click();
  await expect(bottegaFilter).not.toHaveAttribute("aria-busy", /.+/);
  const card = page.locator('.catalog-group[data-catalog-group="bottega"] .product[data-product-id="bottega-de-cecco-aceite-oliva-classico"]');
  await page.evaluate(() => document.fonts.ready);
  await card.scrollIntoViewIfNeeded();
  const source = card.locator(".product-front .product-media");
  // Playwright may scroll the media again for click actionability. The modal
  // must restore the position at activation, not the earlier test setup scroll.
  await source.evaluate(element => element.addEventListener("pointerdown", () => {
    window.__rotationInitialScrollY = window.scrollY;
  }, { once:true, capture:true }));

  await source.click();
  const initialScrollY = await page.evaluate(() => window.__rotationInitialScrollY);
  expect(typeof initialScrollY).toBe("number");
  await expect(card).toHaveClass(/product-expanded/);
  await page.setViewportSize({ width:844, height:390 });
  await expect(card).toHaveClass(/product-expanded-open/);
  await expect(card).not.toHaveClass(/product-expanded-animating/);
  await expect.poll(() => card.evaluate(element => element.getBoundingClientRect().right <= 845 && element.getBoundingClientRect().bottom <= 391)).toBe(true);

  const safety = card.locator(".product-back .product-safety");
  const ingredientPanel = card.locator(".product-back .product-expanded-ingredients");
  await expect(safety).toBeHidden();
  await expect(ingredientPanel).toBeVisible();
  await expect(ingredientPanel).toContainText("Olivas");
  await card.locator(".product-back").focus();

  const expectExpandedFit = async (viewport, label) => {
    const metrics = await card.evaluate((element, expectedViewport) => {
      const visible = node => node && getComputedStyle(node).display !== "none" && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0;
      const fits = (child, parent) => {
        const inner = child.getBoundingClientRect(), outer = parent.getBoundingClientRect();
        return inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
      };
      const back = element.querySelector(".product-back");
      const media = back.querySelector(".product-expanded-media");
      const body = back.querySelector(".product-expanded-body");
      const image = media.querySelector("img");
      const bodyChildren = [...body.children].filter(visible);
      const visual = window.visualViewport || { offsetLeft:0, offsetTop:0, width:window.innerWidth, height:window.innerHeight };
      const box = element.getBoundingClientRect();
      return {
        viewport:[window.innerWidth, window.innerHeight],
        insideViewport:box.left >= visual.offsetLeft - 1
          && box.right <= visual.offsetLeft + visual.width + 1
          && box.top >= visual.offsetTop - 1
          && box.bottom <= visual.offsetTop + visual.height + 1,
        overflow:[element, back, media, body, ...bodyChildren]
          .filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
          .map(node => node.className || node.tagName),
        outside:[back, media, body].filter(node => !fits(node, element)).map(node => node.className),
        outsideBody:bodyChildren.filter(node => !fits(node, body)).map(node => node.className || node.tagName),
        layout:element.classList.contains("bottega-stack") ? "stack" : element.classList.contains("bottega-side") ? "side" : "missing",
        mediaSquare:Math.abs(media.getBoundingClientRect().width - media.getBoundingClientRect().height) <= 1,
        image:{fit:getComputedStyle(image).objectFit,position:getComputedStyle(image).objectPosition,natural:[image.naturalWidth,image.naturalHeight]},
        bodyOverflowY:getComputedStyle(body).overflowY,
        ingredientsVisible:visible(body.querySelector(".product-expanded-ingredients"))
          && body.querySelector(".product-expanded-ingredients")?.textContent.includes("Olivas"),
        focusInside:element.contains(document.activeElement),
        pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        expectedViewport
      };
    }, viewport);
    expect(metrics, label).toEqual({
      viewport:[viewport.width, viewport.height], insideViewport:true, overflow:[], outside:[], outsideBody:[],
      layout:viewport.width <= 640 && viewport.height > viewport.width ? "stack" : "side",
      mediaSquare:true, image:{fit:"contain",position:"50% 50%",natural:[1200,1200]},
      bodyOverflowY:"hidden", ingredientsVisible:true, focusInside:true, pageOverflow:0,
      expectedViewport:viewport
    });
  };

  await expectExpandedFit({ width:844, height:390 }, "Bottega abierta en paisaje");
  await page.setViewportSize({ width:390, height:844 });
  await expect(card).toHaveClass(/product-expanded-open/);
  await expect(card).not.toHaveClass(/product-expanded-animating/);
  await expect.poll(() => card.evaluate(element => element.getBoundingClientRect().right <= 391 && element.getBoundingClientRect().bottom <= 845)).toBe(true);
  await expect(safety).toBeHidden();
  await expect(ingredientPanel).toBeVisible();
  await expect(card.locator(".product-back")).toBeFocused();
  await expectExpandedFit({ width:390, height:844 }, "Bottega abierta de vuelta en retrato");

  await page.keyboard.press("Escape");
  await expect(card).not.toHaveClass(/product-expanded/);
  await expect(source).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(initialScrollY);
});

test("Panzerottis y Raviolis envían el relleno elegido y admiten sabores agotados", async ({ page }) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Salado" }).click();
  const panzerottis = page.locator('[data-product-id="panzerottis"]');
  const raviolis = page.locator('[data-product-id="raviolis"]');
  await expect(panzerottis.locator(".product-tag")).toBeHidden();
  await expect(panzerottis.locator(".product-variant option")).toHaveText([
    "Carne",
    "Ricotta de cabra y espinaca",
    "Mozzarella, salsa y pecorino"
  ]);
  await expect(raviolis.locator("h3")).toHaveText("Raviolis");
  await expect(raviolis.locator(".price")).toContainText("Desde REF 15,00");
  await expect(raviolis.locator(".product-size option")).toHaveText([
    "180 g · REF 15,00",
    "300 g · REF 20,00"
  ]);
  await expect(raviolis.locator(".product-variant option")).toHaveText([
    "Carne",
    "Ricotta de cabra y espinaca"
  ]);
  await openProductCard(page, panzerottis);
  await panzerottis.locator(".product-variant").selectOption({ label: "Mozzarella, salsa y pecorino" });
  await panzerottis.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item h4")).toContainText("Panzerottis");
  await expect(page.locator(".cart-choices")).toHaveText("Mozzarella, salsa y pecorino");
  await page.locator("#closeCart").click();
  await openProductCard(page, raviolis);
  await raviolis.locator(".product-size").selectOption({ label: "300 g · REF 20,00" });
  await raviolis.locator(".product-variant").selectOption({ label: "Carne" });
  await raviolis.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item").filter({ hasText: "Raviolis" })).toContainText("REF 20,00");
  await expect(page.locator(".cart-item").filter({ hasText: "Raviolis" }).locator(".cart-choices")).toHaveText("300 g · Carne");
});

test("un sabor agotado no cambia a preorden sin una selección explícita", async ({ page }) => {
  await page.route("**/config.js*", async route => {
    const response = await route.fetch({ maxRetries: 2 });
    const body = (await response.text())
      .replace("previewMode: false", "previewMode: true")
      .replace(/(id: "panzerottis"[\s\S]*?variants: \[\s*\{ name: "Carne", status: ")available(" \})/, "$1sold-out$2");
    await route.fulfill({ response, body });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Salado" }).click();
  const carne = page.locator('[data-product-id="panzerottis"] .product-variant option').first();
  await expect(carne).toHaveText("Carne · Agotado");
  await expect(carne).toBeDisabled();
  await expect(page.locator('[data-product-id="panzerottis"] .product-tag')).toBeHidden();
  await expect(page.locator('[data-product-id="panzerottis"] .add')).toBeEnabled();
});

test("las tortas bloquean hoy y mañana y exigen dos días de anticipación", async ({ page }) => {
  await openPreview(page);
  const cake = await openProductCard(page, '[data-id="pistacho"]');
  await cake.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  const expectedMinimumDate = await page.evaluate(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + 2);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  });
  await expect(page.locator("#requestedDate")).toHaveAttribute("min", expectedMinimumDate);
  await expect(page.locator("#requestedDate")).toHaveValue(expectedMinimumDate);
  await expect(page.locator("#requestedDateNotice")).toContainText("Hoy y mañana no están disponibles");
});

test("los salados muestran sus instrucciones de preparación confirmadas", async ({ page }) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Salado" }).click();
  for (const id of ["panzerottis", "tequenos-fit", "nuggets-rora", "cachito-fit"]) {
    await expect(page.locator(`[data-product-id="${id}"]`)).toContainText("air fryer u horno");
  }
  await expect(page.locator('[data-product-id="raviolis"]')).toContainText("6 minutos en agua hirviendo");
});

test("el panel puede poner Fomb en preordenar y la tienda respeta los dos días", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fomb", exact: true }).click();
  await page.locator('#fombEditor [data-builder="fomb"] summary').click();
  await page.locator('#fombEditor [data-builder-availability]').selectOption("preorder");
  await page.getByRole("button", { name: "Guardar Fomb" }).click();

  await page.goto("/");
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  const preorder = page.locator('.fomb-flavor[data-flavor="Pistacho"]');
  await expect(preorder).toContainText("Preordenar · 2 días");
  await expect(preorder).toHaveAttribute("data-stock-state", "preorder");
  await expect(preorder).not.toHaveClass(/builder-flavor-sold-out/);
  await expect(preorder).toHaveCSS("opacity", "1");
  await expect(preorder.locator('[data-delta="1"]')).toBeEnabled();
  await page.emulateMedia({reducedMotion:"reduce"});
  const preorderCard = page.locator('.builder-gallery-card[data-flavor="Pistacho"]');
  await expect(preorderCard).not.toHaveClass(/builder-flavor-sold-out/);
  await preorderCard.click();
  const expanded = page.locator('.builder-flavor-flip-card[data-flavor="Pistacho"]');
  await expect(expanded.locator(".builder-flavor-expanded-availability")).toHaveText("Preordenar · 2 días");
  await expect(expanded).not.toHaveClass(/builder-flavor-expanded-sold-out/);
  await expect(expanded.locator('.builder-flavor-quantity-button').last()).toBeEnabled();
  await expanded.locator(".builder-flavor-expanded-media").click();
});

test("el panel permite elegir la disponibilidad de cada sabor", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await page.locator('#fonkiesEditor [data-edit-flavor="fonkies:0"]').click();
  await page.locator('#flavorForm [name="availabilityMode"]').selectOption("preorder");
  await page.getByRole("button", { name: "Guardar sabor" }).click();
  await page.getByRole("button", { name: "Guardar Fonkies" }).click();

  await page.goto("/");
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const selectedFlavor = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"]');
  await expect(selectedFlavor).toContainText("Preordenar · 2 días");
  await expect(selectedFlavor.locator('[data-delta="1"]')).toBeEnabled();
  await expect(page.locator('.fonkie-gallery-card[data-flavor="Chispa de Chocolate Blanco"]')).not.toContainText("Preordenar");
});

test("un sabor agotado conserva nombre, consulta y controles claros sin romper la cuadrícula", async ({ page }) => {
  test.setTimeout(60_000);
  const runtimeErrors = [];
  page.on("pageerror", error => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(`console: ${message.text()}`);
  });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await page.locator('#fonkiesEditor [data-edit-flavor="fonkies:0"]').click();
  await page.locator('#flavorForm [name="availabilityMode"]').selectOption("sold-out");
  await page.getByRole("button", { name: "Guardar sabor" }).click();
  await page.getByRole("button", { name: "Guardar Fonkies" }).click();

  await page.emulateMedia({reducedMotion:"reduce"});
  for (const viewport of [
    { width: 390, height: 844, columns: 1, layout: "stacked" },
    { width: 1366, height: 900, columns: 2, layout: "stacked" }
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
    await openFlavorChoice(page, ".fonkie-builder");

    const row = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"]');
    const available = page.locator('.fonkie-flavor[data-flavor="Chispa de Chocolate Blanco"]');
    const badge = row.locator(".builder-flavor-availability");
    const consult = row.locator(".builder-flavor-consult");
    const stepper = row.locator(".fonkie-stepper");
    const quantityButtons = stepper.locator("button");
    const output = stepper.locator("output");

    await expect(row).toHaveAttribute("data-sold-out", "true");
    await expect(row).toHaveAttribute("data-stock-state", "unavailable");
    await expect(row).toContainText("Chips de Chocolate Oscuro");
    await expect(badge).toHaveText("Agotado");
    await expect(consult).toHaveText("Preguntar disponibilidad");
    await expect(consult).toHaveAttribute("href", /wa\.me\/.*Chips%20de%20Chocolate%20Oscuro/);
    await expect(stepper).toHaveAttribute("aria-disabled", "true");
    await expect(quantityButtons).toHaveCount(2);
    await expect(quantityButtons.first()).toBeDisabled();
    await expect(quantityButtons.last()).toBeDisabled();
    await expect(output).toHaveText("0");
    await quantityButtons.evaluateAll(buttons => buttons.forEach(button => button.click()));
    await expect(output).toHaveText("0");
    await expect(page.locator("#fonkieChoiceCount")).toHaveText("0 elegidos");

    await expect(available).not.toHaveClass(/builder-flavor-sold-out/);
    await expect(available.locator('[data-delta="1"]')).toBeEnabled();
    await available.locator('[data-delta="1"]').click();
    await expect(available.locator("output")).toHaveText("1");
    await available.locator('[data-delta="-1"]').click();
    await expect(available.locator("output")).toHaveText("0");

    const compactLayout = await row.evaluate((element, expectedColumns) => {
      const gridElement = element.parentElement;
      const availableRow = [...gridElement.children].find(candidate => candidate.dataset.soldOut !== "true");
      const nameHost = element.querySelector(".fonkie-flavor-name");
      const badgeElement = element.querySelector(".builder-flavor-availability");
      const consultElement = element.querySelector(".builder-flavor-consult");
      const stepperElement = element.querySelector(".fonkie-stepper");
      const nameNode = [...nameHost.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      const nameRange = document.createRange();
      nameRange.selectNodeContents(nameNode);
      const nameLineBoxes = [...nameRange.getClientRects()];
      const boxes = {
        row: element.getBoundingClientRect(),
        available: availableRow.getBoundingClientRect(),
        nameHost: nameHost.getBoundingClientRect(),
        name: nameRange.getBoundingClientRect(),
        badge: badgeElement.getBoundingClientRect(),
        consult: consultElement.getBoundingClientRect(),
        stepper: stepperElement.getBoundingClientRect()
      };
      const inside = (child, parent) => child.left >= parent.left - 1
        && child.right <= parent.right + 1
        && child.top >= parent.top - 1
        && child.bottom <= parent.bottom + 1;
      const overlapArea = (left, right) => Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left))
        * Math.max(0, Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top));
      const rowStyle = getComputedStyle(element);
      const availableStyle = getComputedStyle(availableRow);
      const nameStyle = getComputedStyle(nameHost);
      const badgeStyle = getComputedStyle(badgeElement);
      const nameBackgroundValues = nameStyle.backgroundColor.match(/[\d.]+/g)?.map(Number) || [];
      return {
        columns: getComputedStyle(gridElement).gridTemplateColumns.split(" ").filter(Boolean).length,
        expectedColumns,
        sameVisualRow: Math.abs(boxes.row.top - boxes.available.top) <= 1,
        equalWidths: Math.abs(boxes.row.width - boxes.available.width) <= 1,
        ordered: expectedColumns === 1
          ? boxes.row.bottom <= boxes.available.top + 1
          : boxes.row.right <= boxes.available.left + 1,
        rowsDoNotOverlap: overlapArea(boxes.row, boxes.available) <= 1,
        rowFits: element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1,
        childrenInside: [boxes.nameHost, boxes.badge, boxes.consult, boxes.stepper].every(box => inside(box, boxes.row)),
        nameBeforeStepper: boxes.nameHost.right <= boxes.stepper.left + 1,
        nameVisible: nameLineBoxes.length > 0 && nameLineBoxes.every(box => box.width > 1 && box.height > 1)
          && nameStyle.visibility === "visible" && nameStyle.opacity === "1",
        nameFontSize: Number.parseFloat(nameStyle.fontSize),
        buttonsTouchable: [...stepperElement.querySelectorAll("button")].every(button => {
          const box = button.getBoundingClientRect();
          return box.width >= 44 && box.height >= 44 && inside(box, boxes.row);
        }),
        noTextOverlap: nameLineBoxes.every(box => overlapArea(box, boxes.badge) <= 1
          && overlapArea(box, boxes.consult) <= 1)
          && overlapArea(boxes.badge, boxes.consult) <= 1,
        nameBackgroundAlpha: nameStyle.backgroundColor.startsWith("rgba")
          ? (nameBackgroundValues[3] ?? 1)
          : 1,
        rowReadable: Number.parseFloat(rowStyle.opacity) >= .85,
        rowVisualDiffers: rowStyle.backgroundImage !== availableStyle.backgroundImage
          || rowStyle.backgroundColor !== availableStyle.backgroundColor
          || rowStyle.borderColor !== availableStyle.borderColor
          || rowStyle.boxShadow !== availableStyle.boxShadow,
        badgeDisplay: badgeStyle.display,
        badgeCompact: boxes.badge.width < boxes.nameHost.width * .8,
        pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth
      };
    }, viewport.columns);
    expect(compactLayout.columns).toBe(compactLayout.expectedColumns);
    expect(compactLayout.sameVisualRow).toBe(viewport.columns > 1);
    expect(compactLayout.equalWidths).toBe(true);
    expect(compactLayout.ordered).toBe(true);
    expect(compactLayout.rowsDoNotOverlap).toBe(true);
    expect(compactLayout.rowFits).toBe(true);
    expect(compactLayout.childrenInside).toBe(true);
    expect(compactLayout.nameBeforeStepper).toBe(true);
    expect(compactLayout.nameVisible).toBe(true);
    expect(compactLayout.nameFontSize).toBeGreaterThanOrEqual(13);
    expect(compactLayout.buttonsTouchable).toBe(true);
    expect(compactLayout.noTextOverlap).toBe(true);
    expect(compactLayout.nameBackgroundAlpha).toBeLessThan(.2);
    expect(compactLayout.rowReadable).toBe(true);
    expect(compactLayout.rowVisualDiffers).toBe(true);
    expect(compactLayout.badgeDisplay).toBe("inline-flex");
    expect(compactLayout.badgeCompact).toBe(true);
    expect(compactLayout.pageFits).toBe(true);

    const soldOutCard = page.locator('.fonkie-gallery-card[data-flavor="Chips de Chocolate Oscuro"]');
    await expect(soldOutCard).toHaveClass(/builder-flavor-sold-out/);
    await expect(soldOutCard.locator("img")).not.toHaveCSS("filter", "none");
    const galleryLayout = await soldOutCard.evaluate(element => {
      const availableCard = [...element.parentElement.children]
        .find(candidate => candidate.dataset.soldOut !== "true");
      const label = element.querySelector(":scope > span");
      const availableLabel = availableCard.querySelector(":scope > span");
      const badgeElement = label.querySelector(".builder-flavor-availability");
      const nameNode = [...label.childNodes]
        .find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      const nameRange = document.createRange();
      nameRange.selectNodeContents(nameNode);
      const nameLineBoxes = [...nameRange.getClientRects()];
      const boxes = {
        card: element.getBoundingClientRect(),
        label: label.getBoundingClientRect(),
        badge: badgeElement.getBoundingClientRect()
      };
      const inside = (child, parent) => child.left >= parent.left - 1
        && child.right <= parent.right + 1
        && child.top >= parent.top - 1
        && child.bottom <= parent.bottom + 1;
      const overlapArea = (left, right) => Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left))
        * Math.max(0, Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top));
      const style = getComputedStyle(label);
      const availableStyle = getComputedStyle(availableLabel);
      const imageStyle = getComputedStyle(element.querySelector("img"));
      const availableImageStyle = getComputedStyle(availableCard.querySelector("img"));
      return {
        cardFits: element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1,
        contentInside: inside(boxes.label, boxes.card) && inside(boxes.badge, boxes.label),
        nameVisible: nameLineBoxes.length > 0
          && nameLineBoxes.every(box => box.width > 1 && box.height > 1 && inside(box, boxes.label))
          && style.visibility === "visible" && Number.parseFloat(style.opacity) >= .85,
        noOverlap: nameLineBoxes.every(box => overlapArea(box, boxes.badge) <= 1),
        labelTreatmentMatchesAvailable: style.backgroundColor === availableStyle.backgroundColor
          && style.backgroundImage === availableStyle.backgroundImage,
        imageTreatmentDiffers: imageStyle.filter !== availableImageStyle.filter
          || imageStyle.opacity !== availableImageStyle.opacity,
        soldOutImageFilter: imageStyle.filter,
        soldOutImageOpacity: imageStyle.opacity,
        soldOutMediaBackground: getComputedStyle(element).backgroundColor
      };
    });
    expect(galleryLayout.cardFits).toBe(true);
    expect(galleryLayout.contentInside).toBe(true);
    expect(galleryLayout.nameVisible).toBe(true);
    expect(galleryLayout.noOverlap).toBe(true);
    expect(galleryLayout.labelTreatmentMatchesAvailable).toBe(true);
    expect(galleryLayout.imageTreatmentDiffers).toBe(true);
    await soldOutCard.click();
    const expanded = page.locator(".builder-flavor-flip-card");
    await expect(expanded).toHaveAttribute("data-flavor", "Chips de Chocolate Oscuro");
    await expect(expanded.locator(".builder-flavor-expanded-availability")).toHaveText("Agotado");
    await expect(expanded).toHaveClass(/builder-flavor-expanded-sold-out/);
    await expect(expanded.locator(".builder-flavor-expanded-media img")).not.toHaveCSS("filter", "none");
    await expect(expanded.locator(".builder-flavor-expanded-consult")).toBeVisible();
    await expect(expanded.locator(".builder-flavor-quantity-output")).toHaveText("0");
    await expect(expanded.locator('.builder-flavor-quantity-button').first()).toBeDisabled();
    await expect(expanded.locator('.builder-flavor-quantity-button').last()).toBeDisabled();
    await waitForExpandedFlavorLayout(expanded, viewport.layout);
    await expectExpandedFlavorLayoutFits(expanded, { fixed: true, layout: viewport.layout });
    const expandedSoldOutTreatment = await expanded.evaluate(element => {
      const media = element.querySelector(".builder-flavor-expanded-media");
      const image = media.querySelector("img");
      const imageStyle = getComputedStyle(image);
      return {
        filter: imageStyle.filter,
        opacity: imageStyle.opacity,
        background: getComputedStyle(media).backgroundColor
      };
    });
    expect(expandedSoldOutTreatment).toEqual({
      filter: galleryLayout.soldOutImageFilter,
      opacity: galleryLayout.soldOutImageOpacity,
      background: galleryLayout.soldOutMediaBackground
    });

    await page.keyboard.press("ArrowRight");
    await expect(expanded.locator(".builder-flavor-expanded-details h3")).toHaveText("Chispa de Chocolate Blanco");
    await expect(expanded).not.toHaveClass(/builder-flavor-expanded-sold-out/);
    await expect(expanded.locator(".builder-flavor-expanded-media img")).toHaveCSS("filter", "none");
    await expect(expanded.locator(".builder-flavor-expanded-media img")).toHaveCSS("opacity", "1");

    await page.keyboard.press("ArrowLeft");
    await expect(expanded.locator(".builder-flavor-expanded-details h3")).toHaveText("Chips de Chocolate Oscuro");
    await expect(expanded).toHaveClass(/builder-flavor-expanded-sold-out/);
    await expect(expanded.locator(".builder-flavor-expanded-media img")).toHaveCSS(
      "filter",
      galleryLayout.soldOutImageFilter
    );
    await expect(expanded.locator(".builder-flavor-expanded-media img")).toHaveCSS(
      "opacity",
      galleryLayout.soldOutImageOpacity
    );
    await expanded.locator(".builder-flavor-expanded-media").click();
    await expect(expanded).toHaveCount(0);
  }
  expect(runtimeErrors).toEqual([]);
});

test("el panel migra los productos legacy de dos días a preorden sin perder el plazo", async ({ page }) => {
  await page.goto("/admin/");
  const configuredPreorderCakes = await page.evaluate(() => window.FONTANA_CONFIG.dynamicCatalog
    .filter(product => ["ballerine", "tentacion-coco", "crumbl-blueberry", "brownie-fit", "mini-cake"].includes(product.id))
    .map(product => ({ label:product.availabilityLabel, days:product.minimumBusinessDays })));
  expect(configuredPreorderCakes).toHaveLength(5);
  expect(configuredPreorderCakes.every(product => product.label === "POR ENCARGO · 2 DÍAS" && product.days === 2)).toBe(true);
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  const cake = page.locator('[data-product-id="pistacho"]');
  await expect(cake).toContainText("Preordenar · 2 días");
  await cake.locator('[data-edit="pistacho"]').click();
  await expect(page.locator('#productForm [name="availabilityMode"]')).toHaveValue("preorder");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  const migrated = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    const product = state.products?.find(item => item.id === "pistacho");
    return product && {
      availabilityMode:product.availabilityMode,
      minimumBusinessDays:product.minimumBusinessDays,
      allowPreorder:product.allowPreorder,
      immediate:product.immediate
    };
  });
  expect(migrated).toEqual({availabilityMode:"preorder",minimumBusinessDays:2,allowPreorder:true,immediate:false});
});

test("Inventario es la única cantidad de Fonkies y Fomb y actualiza la tienda", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();

  const editor = page.locator('#fonkiesEditor [data-builder="fonkies"]');
  await expect(editor.locator('[data-builder-field="stockQuantity"]')).toHaveCount(0);
  await expect(editor.locator('[data-builder-field="immediate"]')).toHaveCount(0);
  await expect(editor.locator('[data-builder-field="allowPreorder"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Fomb", exact: true }).click();
  const fombEditor = page.locator('#fombEditor [data-builder="fomb"]');
  await expect(fombEditor.locator('[data-builder-field="stockQuantity"]')).toHaveCount(0);
  await expect(fombEditor.locator('[data-builder-field="immediate"]')).toHaveCount(0);
  await expect(fombEditor.locator('[data-builder-field="allowPreorder"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await editor.getByRole("button", { name: "Ver inventario" }).click();
  await expect(page.locator('[data-panel="inventory"]')).toHaveClass(/active/);
  await expect(page.locator("#inventoryKindFilter")).toHaveValue("fonkies");

  const inventoryRow = page.locator("#inventoryList .inventory-row").filter({ hasText: "Chips de Chocolate Oscuro" });
  await expect(inventoryRow).toHaveCount(1);
  await expect(inventoryRow).toContainText("Control inactivo");
  await inventoryRow.locator("[data-stock-value]").fill("3");
  await expect(inventoryRow.locator("[data-track-stock]")).toBeChecked();
  await inventoryRow.getByRole("button", { name: "Guardar" }).click();
  await expect(inventoryRow).toContainText("3 disponibles");

  await page.goto("/");
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  const card = page.locator('.fonkie-gallery-card[data-flavor="Chips de Chocolate Oscuro"]');
  await expect(card.locator(".builder-flavor-availability")).toHaveText("Entrega inmediata");
  await expect(page.locator(".fonkie-builder")).toHaveAttribute("data-immediate", "false");

  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  await page.locator("#inventoryKindFilter").selectOption("fonkies");
  const minimumFonkieRow = page.locator("#inventoryList .inventory-row").filter({ hasText: "Chips de Chocolate Oscuro" });
  await minimumFonkieRow.locator("[data-stock-value]").fill("4");
  await minimumFonkieRow.getByRole("button", { name: "Guardar" }).click();
  await expect(minimumFonkieRow).toContainText("4 disponibles");

  await page.goto("/");
  await expect(page.locator(".fonkie-builder")).toHaveAttribute("data-immediate", "true");

  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  await page.locator("#inventoryKindFilter").selectOption("fonkies");
  const zeroRow = page.locator("#inventoryList .inventory-row").filter({ hasText: "Chips de Chocolate Oscuro" });
  await zeroRow.locator("[data-stock-value]").fill("0");
  await zeroRow.getByRole("button", { name: "Guardar" }).click();
  await expect(zeroRow).toContainText("0 disponibles");

  await page.locator("#inventoryKindFilter").selectOption("fomb");
  const fombRow = page.locator("#inventoryList .inventory-row").filter({ hasText: "Pistacho" });
  await fombRow.locator("[data-stock-value]").fill("2");
  await fombRow.getByRole("button", { name: "Guardar" }).click();
  await expect(fombRow).toContainText("2 disponibles");

  await page.goto("/");
  const preorderCard = page.locator('.fonkie-gallery-card[data-flavor="Chips de Chocolate Oscuro"]');
  await expect(preorderCard.locator(".builder-flavor-availability")).toHaveText("Agotado");
  await expect(page.locator(".fonkie-builder")).toHaveAttribute("data-immediate", "false");
  const immediateFomb = page.locator('.builder-gallery-card[data-flavor="Pistacho"]');
  await expect(immediateFomb.locator(".builder-flavor-availability")).toHaveText("Entrega inmediata");
  await expect(page.locator(".fomb-builder")).toHaveAttribute("data-immediate", "false");

  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  await page.locator("#inventoryKindFilter").selectOption("fomb");
  const minimumFombRow = page.locator("#inventoryList .inventory-row").filter({ hasText: "Pistacho" });
  await minimumFombRow.locator("[data-stock-value]").fill("4");
  await minimumFombRow.getByRole("button", { name: "Guardar" }).click();
  await expect(minimumFombRow).toContainText("4 disponibles");

  await page.goto("/");
  await expect(page.locator(".fomb-builder")).toHaveAttribute("data-immediate", "true");
});

test("renombrar conserva el SKU y recrear un sabor no hereda inventario anterior", async ({ page }) => {
  const originalName = "Sabor temporal de inventario";
  const renamedName = "Sabor temporal renombrado";
  const storedFlavor = name => page.evaluate(flavorName => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    return state.builders?.fonkies?.flavors?.find(flavor => flavor.name === flavorName) || null;
  }, name);
  const addFlavor = async name => {
    await page.locator('#fonkiesEditor [data-add-flavor="fonkies"]').click();
    await page.locator('#flavorForm [name="name"]').fill(name);
    await page.locator('#flavorForm [name="ingredients"]').fill("Ingrediente de prueba");
    await page.getByRole("button", { name: "Guardar sabor" }).click();
    await page.getByRole("button", { name: "Guardar Fonkies" }).click();
  };

  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await addFlavor(originalName);
  const first = await storedFlavor(originalName);
  expect(first.inventoryKey).toMatch(/^sabor-temporal-de-inventario-[a-z0-9]+$/);

  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  await page.locator("#inventoryKindFilter").selectOption("fonkies");
  const originalInventoryRow = page.locator("#inventoryList .inventory-row").filter({ hasText: originalName });
  await originalInventoryRow.locator("[data-stock-value]").fill("5");
  await originalInventoryRow.getByRole("button", { name: "Guardar" }).click();
  await expect(originalInventoryRow).toContainText("5 disponibles");
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();

  const firstRow = page.locator("#fonkiesEditor .flavor-row").filter({ hasText: originalName });
  await expect(firstRow).toContainText("5 disp.");
  await firstRow.getByRole("button", { name: "Editar sabor" }).click();
  await page.locator('#flavorForm [name="name"]').fill(renamedName);
  await page.getByRole("button", { name: "Guardar sabor" }).click();
  await page.getByRole("button", { name: "Guardar Fonkies" }).click();
  const renamed = await storedFlavor(renamedName);
  expect(renamed.inventoryKey).toBe(first.inventoryKey);

  const renamedRow = page.locator("#fonkiesEditor .flavor-row").filter({ hasText: renamedName });
  page.once("dialog", dialog => dialog.accept());
  await renamedRow.getByRole("button", { name: "Eliminar sabor" }).click();
  await page.getByRole("button", { name: "Guardar Fonkies" }).click();
  await addFlavor(renamedName);
  const recreated = await storedFlavor(renamedName);
  expect(recreated.inventoryKey).not.toBe(first.inventoryKey);
  expect(recreated.inventoryKey).toMatch(/^sabor-temporal-renombrado-[a-z0-9]+$/);
  const recreatedRow = page.locator("#fonkiesEditor .flavor-row").filter({ hasText: renamedName });
  await expect(recreatedRow).toContainText("Control inactivo");
  await expect(recreatedRow).not.toContainText("5 disp.");
});

test("guardar un producto lo publica y refleja directamente en la tienda", async ({ page }) => {
  await page.goto("/admin/");
  await expect(page.getByRole("heading", { name: "Gestiona Fontana" })).toBeVisible();
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await expect(page.getByRole("heading", { name: /Buenos días, Fontana/i })).toBeVisible();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator('[data-product-id="ballerine"] [data-edit="ballerine"]').click();
  await page.locator('#productForm [name="description"]').fill("Disponible para celebrar hoy.");
  await page.locator('#productForm [name="promo"]').check();
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.locator("#saveStatus")).toHaveText("Borrador local guardado");

  await page.goto("/");
  await page.getByRole("button", { name: "Promo del día" }).click();
  const ballerine = page.locator('[data-product-id="ballerine"]');
  await expect(ballerine).toBeVisible();
  await expect(ballerine).toContainText("Disponible para celebrar hoy.");
  await expect(ballerine.locator(".product-tags")).toContainText("PREORDENAR · 2 DÍAS");
  await expect(ballerine.locator(".product-tags")).toContainText("PROMOCIÓN DEL DÍA");
});

test("el panel permite editar u ocultar el peso y volumen de cada producto", async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name:"Entrar al panel" }).click();
  await page.getByRole("button", { name:"Productos", exact:true }).click();
  await page.locator('[data-product-id="agua-minalba-600"] [data-edit="agua-minalba-600"]').click();

  const form = page.locator("#productForm");
  const weightFieldset = form.locator(".weight-fieldset");
  await expect(form.locator('[name="weightEnabled"]')).toBeChecked();
  await expect(form.locator('[name="weightValue"]')).toHaveValue("355");
  await expect(form.locator('[name="weightUnit"]')).toHaveValue("ml");
  await expect(form.locator("[data-weight-fields]")).toBeVisible();
  await expect(form.locator("[data-weight-custom]")).toBeHidden();
  expect(await form.locator('[name="weightUnit"] option').evaluateAll(options => options.map(option => option.value))).toEqual(["mg","g","kg","ml","l","custom"]);

  await form.locator('[name="weightValue"]').fill("1.5");
  await form.locator('[name="weightUnit"]').selectOption("l");
  await expect(form.locator("[data-weight-preview]")).toHaveText("Vista previa: 1,5 L");
  expect(await weightFieldset.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.setViewportSize({ width:1280, height:900 });
  expect(await weightFieldset.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await form.getByRole("button", { name:"Guardar producto" }).click();
  await page.getByRole("button", { name:"Guardar cambios" }).click();

  await page.goto("/");
  await expect(page.locator('[data-product-id="agua-minalba-600"] .diet')).toHaveText("1,5 L");

  await page.goto("/admin/");
  await page.getByRole("button", { name:"Entrar al panel" }).click();
  await page.getByRole("button", { name:"Productos", exact:true }).click();
  await page.locator('[data-product-id="pistacho"] [data-edit="pistacho"]').click();
  await expect(form.locator('[name="weightEnabled"]')).toBeChecked();
  await expect(form.locator('[name="weightUnit"]')).toHaveValue("custom");
  await expect(form.locator('[name="weightCustom"]')).toHaveValue("25 CM · 1 KG");
  await form.getByRole("button", { name:"Cancelar" }).click();

  await page.locator('[data-product-id="agua-minalba-600"] [data-edit="agua-minalba-600"]').click();
  await form.locator('[name="weightEnabled"]').uncheck();
  await expect(form.locator("[data-weight-fields]")).toBeHidden();
  await expect(form.locator("[data-weight-preview]")).toHaveText("No se mostrará peso ni volumen en la tienda.");
  await form.getByRole("button", { name:"Guardar producto" }).click();
  await page.getByRole("button", { name:"Guardar cambios" }).click();

  const storedWeight = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    return state.products?.find(product => product.id === "agua-minalba-600")?.weight;
  });
  expect(storedWeight).toBe("");
  await page.goto("/");
  await expect(page.locator('[data-product-id="agua-minalba-600"] .diet')).toHaveText("REFRIGERADA");
});

test("el panel administrador lista y conserva los 11 Bottega con precio, marca y categoría", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator("#categoryFilter").selectOption("bottega");
  const rows = page.locator("#productList .product-row");
  await expect(rows).toHaveCount(expectedBottegaProducts.length);
  await expect(rows.locator(".product-price-summary")).toContainText(Array(expectedBottegaProducts.length).fill("REF 10,00"));
  await page.getByRole("button", { name:"Guardar cambios" }).click();

  const storedProducts = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    return (state.products || []).filter(product => product.category === "bottega")
      .map(product => ({id:product.id,brand:product.brand || "",price:product.price}));
  });
  expect(storedProducts).toHaveLength(expectedBottegaProducts.length);
  for (const expectedProduct of expectedBottegaProducts) {
    expect(storedProducts.find(product => product.id === expectedProduct.id)).toEqual({
      id:expectedProduct.id,
      brand:expectedProduct.brand,
      price:10
    });
  }

  await page.getByRole("button", { name:"Inventario", exact:true }).click();
  const inventoryRows = page.locator('#inventoryList .inventory-row[data-sku^="product:bottega-"]');
  await expect(inventoryRows).toHaveCount(expectedBottegaProducts.length);
  expect(await inventoryRows.locator("[data-track-stock]").evaluateAll(inputs => inputs.every(input => !input.checked))).toBe(true);
  await page.getByRole("button", { name:"Productos", exact:true }).click();
  await page.locator("#categoryFilter").selectOption("bottega");

  const expectedProduct = expectedBottegaProducts[0];
  const row = page.locator(`#productList .product-row[data-product-id="${expectedProduct.id}"]`);
  await row.locator(`[data-edit="${expectedProduct.id}"]`).click();
  const form = page.locator("#productForm");
  await expect(form.locator('[name="category"]')).toHaveValue("bottega");
  await expect(form.locator('[name="price"]')).toHaveValue("10");
  await expect(form.locator('[name="brand"]')).toHaveValue(expectedProduct.brand);
  await form.locator('[name="brand"]').fill("De Cecco · Bottega");
  await form.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await page.reload();
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator("#categoryFilter").selectOption("bottega");
  await page.locator(`[data-product-id="${expectedProduct.id}"] [data-edit="${expectedProduct.id}"]`).click();
  await expect(page.locator('#productForm [name="category"]')).toHaveValue("bottega");
  await expect(page.locator('#productForm [name="price"]')).toHaveValue("10");
  await expect(page.locator('#productForm [name="brand"]')).toHaveValue("De Cecco · Bottega");

  const savedProduct = await page.evaluate(id => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    const product = state.products?.find(entry => entry.id === id);
    return product && {category:product.category,price:product.price,brand:product.brand};
  }, expectedProduct.id);
  expect(savedProduct).toEqual({category:"bottega",price:10,brand:"De Cecco · Bottega"});
});

test("Bottega se muestra como fallback pendiente sin crear pedidos inválidos mientras D1 no lo publica", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/admin/");
  await page.getByRole("button", { name:"Entrar al panel" }).click();
  await page.getByRole("button", { name:"Guardar cambios" }).click();
  const publishedState = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    state.products = (state.products || []).filter(product => product.category !== "bottega");
    state.operations = {verified:true,electricityEnabled:true};
    return state;
  });

  const apiOrigin = "http://fontana.localhost:8767";
  const orderRequests = {validate:0,reserve:0};
  await page.route("https://api.fontanasingluten.com/v1/**", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const headers = {
      "access-control-allow-origin":apiOrigin,
      "access-control-allow-credentials":"true",
      "access-control-allow-methods":"GET, POST, PUT, OPTIONS",
      "access-control-allow-headers":"content-type"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({status:204,headers});
      return;
    }
    let payload = {};
    if (pathname === "/v1/catalog") payload = {state:publishedState};
    else if (pathname === "/v1/orders/validate") {
      orderRequests.validate += 1;
      payload = {error:"invalid_product"};
    } else if (pathname === "/v1/orders/reserve") {
      orderRequests.reserve += 1;
      payload = {error:"invalid_product"};
    }
    else if (pathname === "/v1/auth/login") payload = {ok:true,username:"fontana-test",displayName:"Fontana",role:"owner"};
    else if (pathname === "/v1/admin/catalog") payload = {state:publishedState,revision:7};
    else if (pathname === "/v1/admin/operations") payload = {electricityEnabled:true,updatedAt:null,updatedBy:"fontana-test",affectedCount:0};
    else if (pathname === "/v1/admin/inventory") payload = {items:[],summary:{tracked:0,available:0,reserved:0,soldOut:0}};
    else if (pathname === "/v1/admin/orders") payload = {items:[],summary:{reserved:0,confirmed:0,expired:0}};
    else if (pathname === "/v1/admin/sales") payload = {items:[],summary:{todayCents:0,monthCents:0,yearCents:0,allCents:0,confirmedCount:0,pendingCount:0}};
    else if (pathname === "/v1/admin/activity") payload = {items:[]};
    await route.fulfill({status:200,contentType:"application/json",headers,body:JSON.stringify(payload)});
  });

  await page.setViewportSize({width:320,height:568});
  await page.goto(`${apiOrigin}/`);
  await expect(page.locator("#products")).toHaveClass(/catalog-organized/);
  await page.getByRole("button", {name:"Bottega",exact:true}).click();
  const fallbackCards = page.locator('.catalog-group[data-catalog-group="bottega"] .product[data-category="bottega"]');
  await expect(fallbackCards).toHaveCount(expectedBottegaProducts.length);
  await expect(fallbackCards.locator(".price")).toHaveText(Array(expectedBottegaProducts.length).fill("REF\u00a010,00"));
  await expect(fallbackCards).toContainText(Array(expectedBottegaProducts.length).fill("Consultar disponibilidad"));
  expect(await fallbackCards.evaluateAll(cards => cards.every(card => card.dataset.catalogManaged === "false"))).toBe(true);
  await expect(fallbackCards.locator(".add")).toHaveCount(0);
  const consultationLinks = fallbackCards.locator('.product-quote');
  await expect(consultationLinks).toHaveCount(expectedBottegaProducts.length);
  await expect(consultationLinks).toHaveText(Array(expectedBottegaProducts.length).fill("Consultar disponibilidad"));
  expect(await consultationLinks.evaluateAll(links => links.every(link => (
    link.href.startsWith("https://wa.me/")
      && link.target === "_blank"
      && link.rel.split(/\s+/).includes("noopener")
  )))).toBe(true);
  expect(await page.evaluate(() => window.FONTANA_CONFIG.dynamicCatalog
    .filter(product => product.category === "bottega")
    .every(product => product.price === 10))).toBe(true);

  await page.evaluate(() => document.fonts?.ready);
  await expect(page.locator('.catalog-group[data-catalog-group="bottega"] .catalog-group-grid')).not.toHaveClass(/product-height-syncing/);
  for (const expectedProduct of expectedBottegaProducts) {
    const card = page.locator(`.catalog-group[data-catalog-group="bottega"] .product[data-product-id="${expectedProduct.id}"]`);
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator(".product-front img").evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    const compact = await card.evaluate(element => {
      const front = element.querySelector(".product-front"), body = front.querySelector(".product-body"), footer = body.querySelector(".product-footer");
      const measured = [element, element.querySelector(".product-flip-inner"), front, body, footer, ...footer.children];
      const outer = footer.getBoundingClientRect();
      return {
        overflow:measured.filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map(node => node.className || node.tagName),
        outside:[...footer.children].filter(node => { const box = node.getBoundingClientRect(); return box.left < outer.left - 1 || box.right > outer.right + 1 || box.top < outer.top - 1 || box.bottom > outer.bottom + 1; }).map(node => node.className),
        pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      };
    });
    expect(compact, `${expectedProduct.id} pendiente compacta`).toEqual({overflow:[],outside:[],pageOverflow:0});

    await openProductCard(page, card);
    await expect(card).toHaveClass(/product-expanded-open/);
    const safety = card.locator(".product-back .product-safety");
    const ingredientPanel = card.locator(".product-back .product-expanded-ingredients");
    await expect(safety).toBeHidden();
    await expect(ingredientPanel).toBeVisible();
    await expect(ingredientPanel).toContainText(expectedProduct.ingredients);
    const expanded = await card.evaluate((element, expectedIngredients) => {
      const back = element.querySelector(".product-back"), body = back.querySelector(".product-expanded-body"), footer = body.querySelector(".product-footer"), ingredientPanel = body.querySelector(".product-expanded-ingredients");
      const measured = [element, element.querySelector(".product-flip-inner"), back, body, footer, ingredientPanel, ...footer.children];
      const outer = footer.getBoundingClientRect();
      const viewport = window.visualViewport || {offsetLeft:0,offsetTop:0,width:window.innerWidth,height:window.innerHeight};
      const box = element.getBoundingClientRect();
      return {
        insideViewport:box.left >= viewport.offsetLeft - 1 && box.right <= viewport.offsetLeft + viewport.width + 1 && box.top >= viewport.offsetTop - 1 && box.bottom <= viewport.offsetTop + viewport.height + 1,
        overflow:measured.filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map(node => node.className || node.tagName),
        outside:[...footer.children].filter(node => { const child = node.getBoundingClientRect(); return child.left < outer.left - 1 || child.right > outer.right + 1 || child.top < outer.top - 1 || child.bottom > outer.bottom + 1; }).map(node => node.className),
        bodyOverflowY:getComputedStyle(body).overflowY,
        ingredientsVisible:getComputedStyle(ingredientPanel).display !== "none" && ingredientPanel.textContent.includes(expectedIngredients),
        pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      };
    }, expectedProduct.ingredients);
    expect(expanded, `${expectedProduct.id} pendiente expandida`).toEqual({
      insideViewport:true,overflow:[],outside:[],bodyOverflowY:"hidden",ingredientsVisible:true,pageOverflow:0
    });
    await closeProductCard(page);
  }

  await page.evaluate(productId => {
    const product = window.FONTANA_CONFIG.dynamicCatalog.find(item => item.id === productId);
    localStorage.setItem("fontana-cart-v1", JSON.stringify([{
      id:product.id,
      productId:product.id,
      category:product.category,
      name:product.name,
      price:product.price,
      image:product.image,
      choices:"DISPONIBILIDAD POR CONFIRMAR",
      inventory:{kind:"product",productId:product.id,size:"",variant:"",preorder:false,availability:"pending"},
      qty:1
    }]));
  }, expectedBottegaProducts[0].id);
  await page.reload();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item-unavailable")).toHaveCount(1);
  await expect(page.locator("#continueCheckout")).toBeDisabled();
  expect(orderRequests).toEqual({validate:0,reserve:0});

  await page.goto(`${apiOrigin}/admin/`);
  await page.locator("#loginUsername").fill("fontana-test");
  await page.locator("#loginPassword").fill("password-de-prueba");
  await page.getByRole("button", { name:"Entrar al panel" }).click();
  await expect(page.locator("#saveStatus")).toHaveText("11 productos nuevos pendientes de publicar");
  await page.getByRole("button", { name:"Productos", exact:true }).click();
  await page.locator("#categoryFilter").selectOption("bottega");
  const pendingRows = page.locator("#productList .product-row");
  await expect(pendingRows).toHaveCount(expectedBottegaProducts.length);
  await expect(pendingRows.locator(".product-price-summary")).toContainText(Array(expectedBottegaProducts.length).fill("REF 10,00"));
  await expect(pendingRows.locator('[data-store-mode]')).toContainText(Array(expectedBottegaProducts.length).fill('No publicado'));
});

test("Bottega publicada por la API respeta el stock real disponible o en cero", async ({ page }) => {
  await page.setViewportSize({width:320,height:568});
  await page.goto("/admin/");
  await page.getByRole("button", {name:"Entrar al panel"}).click();
  await page.getByRole("button", {name:"Guardar cambios"}).click();
  const productIds = expectedBottegaProducts.slice(0, 2).map(product => product.id);
  const publishedState = await page.evaluate(ids => {
    const state = JSON.parse(localStorage.getItem("fontana-admin-catalog-v1") || "{}");
    state.products = (state.products || []).filter(product => (
      product.category !== "bottega" || ids.includes(product.id)
    )).map(product => {
      if (product.id === ids[0]) return {...product,stockTracked:true,status:"available",allowPreorder:false};
      if (product.id === ids[1]) return {...product,stockTracked:true,status:"sold-out",allowPreorder:false};
      return product;
    });
    state.operations = {verified:true,electricityEnabled:true};
    return state;
  }, productIds);

  const apiOrigin = "http://fontana.localhost:8767";
  let validationRequests = 0;
  await page.route("https://api.fontanasingluten.com/v1/**", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const headers = {
      "access-control-allow-origin":apiOrigin,
      "access-control-allow-methods":"GET, POST, OPTIONS",
      "access-control-allow-headers":"content-type"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({status:204,headers});
      return;
    }
    if (pathname === "/v1/catalog") {
      await route.fulfill({status:200,contentType:"application/json",headers,body:JSON.stringify({state:publishedState})});
      return;
    }
    if (pathname === "/v1/orders/validate") {
      validationRequests += 1;
      await route.fulfill({status:200,contentType:"application/json",headers,body:JSON.stringify({ok:true})});
      return;
    }
    await route.fulfill({status:404,contentType:"application/json",headers,body:JSON.stringify({error:"not_found"})});
  });

  await page.goto(`${apiOrigin}/`);
  await page.getByRole("button", {name:"Bottega",exact:true}).click();
  const group = page.locator('.catalog-group[data-catalog-group="bottega"]');
  const immediate = group.locator(`[data-product-id="${productIds[0]}"]`);
  const soldOut = group.locator(`[data-product-id="${productIds[1]}"]`);
  const unpublished = group.locator(`.product[data-category="bottega"]:not([data-product-id="${productIds[0]}"]):not([data-product-id="${productIds[1]}"])`);

  await expect(group.locator('.product[data-category="bottega"]')).toHaveCount(expectedBottegaProducts.length);
  await expect(immediate).toContainText("DISPONIBLE HOY");
  await expect(immediate).toHaveAttribute("data-catalog-managed", "true");
  await expect(immediate.locator(".add")).toBeVisible();
  await immediate.locator(".add").click();
  await expect.poll(() => validationRequests).toBe(1);
  await expect(immediate.locator(".product-menu-qty")).toHaveText("1");
  const managedCompact = await immediate.evaluate(element => {
    const footer = element.querySelector(".product-front .product-footer");
    const outer = footer.getBoundingClientRect();
    const descendants = [...footer.querySelectorAll("*")].filter(node => { const style = getComputedStyle(node), box = node.getBoundingClientRect(); return style.display !== "none" && box.width > 0 && box.height > 0; });
    const measured = [element, element.querySelector(".product-flip-inner"), element.querySelector(".product-front"), element.querySelector(".product-front .product-body"), footer, ...descendants];
    const controls = descendants.filter(node => node.matches(".diet,.product-minus,.product-menu-qty,.add,.product-quote"));
    const overlaps = [];
    controls.forEach((node, index) => controls.slice(index + 1).forEach(other => {
      const a = node.getBoundingClientRect(), b = other.getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${node.className}|${other.className}`);
    }));
    return {
      overflow:measured.filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map(node => node.className || node.tagName),
      outside:descendants.filter(node => { const box = node.getBoundingClientRect(); return box.left < outer.left - 1 || box.right > outer.right + 1 || box.top < outer.top - 1 || box.bottom > outer.bottom + 1; }).map(node => node.className),
      overlaps,
      pageOverflow:Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    };
  });
  expect(managedCompact).toEqual({overflow:[],outside:[],overlaps:[],pageOverflow:0});
  await expect.poll(() => page.evaluate(productId => {
    const cart = JSON.parse(localStorage.getItem("fontana-cart-v1") || "[]");
    return cart.find(item => item.inventory?.productId === productId)?.inventory?.availability;
  }, productIds[0])).toBe("immediate");

  await expect(soldOut).toContainText("AGOTADO");
  await expect(soldOut.locator(".add")).toHaveCount(0);
  await expect(unpublished).toHaveCount(expectedBottegaProducts.length - productIds.length);
  await expect(unpublished).toContainText(Array(expectedBottegaProducts.length - productIds.length).fill("Consultar disponibilidad"));
  await expect(unpublished.locator(".add")).toHaveCount(0);
});

test("el panel controla los sellos visibles de cada producto", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fomb", exact: true }).click();
  await expect(page.locator('[data-builder="fomb"] [data-builder-field="eggFree"]')).toBeChecked();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator('[data-product-id="ballerine"] [data-edit="ballerine"]').click();
  await expect(page.locator('#productForm [name="glutenFree"]')).toBeChecked();
  await expect(page.locator('#productForm [name="sugarFree"]')).toBeChecked();
  await expect(page.locator('#productForm [name="lactoseFree"]')).toBeChecked();
  await expect(page.locator('#productForm [name="eggFree"]')).not.toBeChecked();
  await page.locator(".dietary-fieldset").screenshot({ path: testInfo.outputPath("sellos-admin-movil.png") });
  await page.locator('#productForm [name="lactoseFree"]').uncheck();
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await page.goto("/");
  const seals = page.locator('[data-product-id="ballerine"] .product-dietary-seal');
  await expect(seals).toHaveCount(2);
  await expect(seals).toHaveText(["Sin gluten", "Sin azúcar"]);
});

test("el panel publica disponible hoy, preordenar y agotado sin romper el carrito", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  const stockRow = page.locator('[data-sku="product:ballerine:base:base"]');
  await stockRow.locator('[data-stock-value]').fill('0');
  await stockRow.locator('[data-track-stock]').check();
  await stockRow.locator('[data-save-stock]').click();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator('[data-product-id="ballerine"] [data-edit="ballerine"]').click();
  await expect(page.locator('#productForm [name="stockQuantity"]')).toBeDisabled();
  await page.locator('#productForm [name="availabilityMode"]').selectOption("preorder");
  await page.locator('#productForm [name="isNew"]').check();
  await page.locator('#productForm [name="customLabels"]').fill("EDICIÓN ESPECIAL");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.locator('[data-product-id="san-pellegrino"] [data-edit="san-pellegrino"]').click();
  await page.locator('#productForm [name="availabilityMode"]').selectOption("sold-out");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await page.goto("/");
  const ballerine = page.locator('[data-product-id="ballerine"]');
  await expect(ballerine.locator(".product-tags")).toContainText("PREORDENAR · 2 DÍAS");
  await expect(ballerine).not.toHaveClass(/product-sold-out/);
  await expect(ballerine).toHaveCSS("opacity", "1");
  await expect(ballerine.locator(".product-tags")).not.toContainText("AGOTADO");
  await expect(ballerine.locator(".product-tags")).toContainText("NUEVO");
  await expect(ballerine.locator(".product-tags")).toContainText("EDICIÓN ESPECIAL");
  await openProductCard(page, ballerine);
  await ballerine.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-choices")).toContainText("PRE-ORDER · 2 días");
  await page.locator("#closeCart").click();
  const soldOut = page.locator('[data-product-id="san-pellegrino"]');
  await expect(soldOut.locator(".product-tags")).toContainText("AGOTADO");
  await expect(soldOut).toHaveClass(/product-sold-out/);
  await expect(soldOut).toHaveCSS("opacity", "0.66");
  await expect(soldOut.locator(".add")).toHaveCount(0);
  await expect(soldOut.locator(".product-quote")).toHaveCount(0);
  await openProductCard(page, soldOut);
  await expect(soldOut).toHaveCSS("opacity", "1");
  await expect(soldOut.locator(".product-expanded-media img")).not.toHaveCSS("filter", "none");
  await closeProductCard(page);
});

test("el panel puede ocultar un producto de toda la tienda", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator('[data-product-id="san-pellegrino"] [data-edit="san-pellegrino"]').click();
  await page.locator('#productForm [name="visible"]').uncheck();
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await page.goto("/");
  await expect(page.locator('[data-product-id="san-pellegrino"]')).toHaveCount(0);
});

test("el panel móvil cierra sus formularios y evita el zoom automático en campos", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "+ Nuevo producto" }).first().click();
  const dialog = page.locator("#productDialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("label").filter({ hasText: "Precio REF" })).toBeVisible();
  await expect(dialog.locator('[name="name"]')).toHaveCSS("font-size", "16px");
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).not.toBeVisible();

  await page.getByRole("button", { name: "+ Nuevo producto" }).first().click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).not.toBeVisible();

  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await page.locator('#fonkiesEditor .builder-settings summary').click();
  await expect(page.locator('#fonkiesEditor .builder-form')).toContainText("Precio REF · 4 iguales");
  await expect(page.locator('#fonkiesEditor .builder-form')).toContainText("Precio extra REF");
  await page.getByRole("button", { name: "Fomb", exact: true }).click();
  await page.locator('#fombEditor .builder-settings summary').click();
  await expect(page.locator('#fombEditor .builder-form')).toContainText("Precio REF · caja de 12");
});

test("el administrador ofrece Face ID y cuentas separadas sin romper la vista móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await expect(page.getByRole("button", { name: "Entrar con Face ID" })).toBeVisible();
  await expect(page.getByText("No necesitas escribir la contraseña. Pulsa Face ID y confirma en tu iPhone.")).toBeVisible();
  await page.getByRole("button", { name: "Entrar con Face ID" }).click();
  await expect(page.locator("#loginStatus")).toHaveText("Face ID se prueba únicamente en el panel publicado.");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Abrir menú de configuración" }).click();
  await page.getByRole("button", { name: "Acceso, usuarios y Face ID" }).click();
  await expect(page.getByRole("heading", { name: "Acceso y Face ID" })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Activar Face ID" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Usuarios del panel" })).toBeVisible();
  await expect(page.locator('#newUserForm [name="displayName"]')).toHaveCSS("font-size", "16px");
  await expect(page.locator('#newUserForm [name="username"]')).toHaveAttribute("autocomplete", "off");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const worker = readFileSync("backend/src/worker.js", "utf8");
  const migration = readFileSync("backend/migrations/0002_multi_user_passkeys.sql", "utf8");
  const discoverableMigration = readFileSync("backend/migrations/0006_discoverable_passkey_login.sql", "utf8");
  const wrangler = readFileSync("backend/wrangler.jsonc", "utf8");
  expect(worker).toContain('/v1/auth/passkey/options');
  expect(worker).toContain('/v1/admin/users');
  expect(worker).toContain('verifyAuthenticationResponse');
  expect(worker).toContain('saveDiscoverablePasskeyChallenge');
  expect(migration).toContain('CREATE TABLE IF NOT EXISTS passkey_credentials');
  expect(migration).toContain("role = 'owner'");
  expect(discoverableMigration).toContain('CREATE TABLE IF NOT EXISTS passkey_login_challenges');
  expect(wrangler).toContain('https://www.fontanasingluten.com');

  const adminScript = readFileSync("admin/admin.js", "utf8");
  expect(adminScript).toContain('await apiFetch("/v1/auth/logout", { method:"POST", body:"{}" })');
  expect(adminScript).not.toContain('currentSession = await apiFetch("/v1/auth/session")');
  expect(adminScript).toContain('(username && verifiedSession.username !== username)');
  expect(adminScript).toContain('fontana-admin-last-username');
});

test("el panel registra ventas manuales y separa la configuración del catálogo", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();

  await expect(page.getByRole("button", { name: "Acceso y Face ID" })).toHaveCount(0);
  await page.getByRole("button", { name: "Abrir menú de configuración" }).click();
  await expect(page.getByRole("button", { name: "Acceso, usuarios y Face ID" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copias y publicación" })).toBeVisible();
  await page.getByRole("button", { name: "Acceso, usuarios y Face ID" }).click();
  await expect(page.getByRole("heading", { name: "Acceso y Face ID" })).toBeVisible();

  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  await page.getByRole("button", { name: "+ Registrar venta" }).click();
  const paymentForm = page.locator("#paymentForm");
  await expect(paymentForm.getByText("Monto total REF", { exact: true })).toBeVisible();
  const orangeCake = page.locator("#saleCatalogPicker .catalog-item").filter({ hasText: "Torta de Manjar de Naranja" });
  await orangeCake.getByRole("button", { name: "Sumar Torta de Manjar de Naranja" }).click();
  await expect(paymentForm.locator('[name="total"]')).toHaveValue("47.00");
  await paymentForm.locator('[name="customerName"]').fill("Cliente de prueba");
  await paymentForm.locator('[name="customerPhone"]').fill("0412 123 4567");
  await paymentForm.locator('.payment-line [name="paidCurrency"]').selectOption("USD");
  await paymentForm.locator('.payment-line [name="paidAmount"]').fill("47.00");
  await paymentForm.getByRole("button", { name: "Confirmar pago y venta" }).click();
  await expect(page.locator("#salesList")).toContainText("Cliente de prueba");
  await expect(page.locator("#salesList")).toContainText("REF 47,00");
  await expect(page.locator("#salesStats")).toContainText("USD 47,00");
  await expect(page.locator("#salesStats")).toContainText("USD funcional");
  await page.screenshot({ path: testInfo.outputPath("ventas-admin-movil.png"), fullPage: false });

  await page.reload();
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  await expect(page.locator("#salesList")).toContainText("Cliente de prueba");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: testInfo.outputPath("ventas-admin-escritorio.png"), fullPage: false });

  const worker = readFileSync("backend/src/worker.js", "utf8");
  const migration = readFileSync("backend/migrations/0003_sales_accounting.sql", "utf8");
  expect(worker).toContain('/v1/admin/sales');
  expect(migration).toContain('CREATE TABLE IF NOT EXISTS sales');
});

test("el checkout móvil no desborda, evita zoom y pliega las personalizaciones", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.waitForLoadState("networkidle");
  const availableCake = page.locator('[data-category="cakes"]').filter({ has: page.locator(".add") }).first();
  await availableCake.evaluate(card => {
    const presentation = document.createElement("select");
    presentation.className = "product-size";
    const option = document.createElement("option");
    option.value = "25 CM";
    option.dataset.price = card.dataset.price;
    option.textContent = "25 CM";
    presentation.appendChild(option);
    card.appendChild(presentation);
  });
  await openProductCard(page, availableCake);
  await availableCake.locator(".product-back .add").click();
  const drink = await openProductCard(page, '[data-product-id="agua-minalba-600"]');
  await drink.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#customerName")).toHaveCSS("font-size", "16px");
  await expect(page.locator("#customerNotes")).toHaveCSS("font-size", "16px");
  const fit = await page.locator("#drawer").evaluate(drawer => {
    const form = drawer.querySelector("#checkoutForm");
    return {
      viewport: window.innerWidth,
      drawerWidth: drawer.getBoundingClientRect().width,
      drawerScrollWidth: drawer.scrollWidth,
      formWidth: form.getBoundingClientRect().width,
      formScrollWidth: form.scrollWidth
    };
  });
  expect(fit.drawerWidth).toBeLessThanOrEqual(fit.viewport);
  expect(fit.drawerScrollWidth).toBeLessThanOrEqual(fit.drawerWidth);
  expect(fit.formScrollWidth).toBeLessThanOrEqual(fit.formWidth);

  await page.locator('#checkoutForm button[type="submit"]').click();
  await expect(page.locator("#checkoutValidation")).toContainText("Nombre y apellido");
  await expect(page.locator("#customerName")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#customerPhone")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#customerName")).toHaveCSS("border-top-color", "rgb(239, 100, 111)");
  await expect(page.locator("#checkoutPreparationGuide")).toContainText("Puede pedirse para el mismo día");
  await expect(page.locator("#checkoutPreparationGuide")).toContainText("Mínimo 2 días de preparación");
  await expect(page.locator("#checkoutPreparationNote")).toContainText("Puedes recibir primero lo disponible");

  await page.locator('input[name="hasAllergies"][value="yes"]').check();
  const customization = page.locator(".item-allergy-field");
  await expect(customization).toHaveCount(1);
  await expect(page.locator("#allergyItemNotes")).not.toContainText("Agua mineral Minalba");
  await expect(customization).not.toHaveAttribute("open", "");
  await expect(customization.locator("textarea")).toBeHidden();
  await expect(customization.locator("textarea")).not.toHaveAttribute("required", "");
  await customization.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2600);
  await page.screenshot({ path: testInfo.outputPath("checkout-movil-compacto-sin-desborde.png"), fullPage: false });
  await customization.locator("summary").click();
  await expect(customization.locator("textarea")).toBeVisible();
});

test("el calendario conserva el ajuste de ancho para Safari móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);

  const contract = await page.locator("#requestedDate").evaluate(input => {
    const rules = [...document.styleSheets].flatMap(sheet => {
      try {
        return [...sheet.cssRules];
      } catch {
        return [];
      }
    });
    const rule = rules.find(candidate => candidate.selectorText === '.checkout-form input[type="date"]');
    const style = rule?.style;
    const computed = getComputedStyle(input);
    return {
      dateInputTypes:["requestedDate", "immediateRequestedDate", "preparedRequestedDate"]
        .map(id => document.querySelector(`#${id}`)?.type),
      width:style?.getPropertyValue("width") || "",
      inlineSize:style?.getPropertyValue("inline-size") || "",
      minWidth:style?.getPropertyValue("min-width") || "",
      maxWidth:style?.getPropertyValue("max-width") || "",
      justifySelf:style?.getPropertyValue("justify-self") || "",
      appearance:computed.appearance
    };
  });

  expect(contract).toEqual({
    dateInputTypes:["date", "date", "date"],
    width:"auto",
    inlineSize:"auto",
    minWidth:"0px",
    maxWidth:"100%",
    justifySelf:"stretch",
    appearance:"auto"
  });
});

test("un pedido mixto puede recibirse junto o dividirse en dos momentos", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.waitForLoadState("networkidle");
  const availableCake = page.locator('[data-category="cakes"]').filter({ has: page.locator(".add") }).first();
  await openProductCard(page, availableCake);
  await availableCake.locator(".product-back .add").click();
  const drink = await openProductCard(page, '[data-product-id="agua-minalba-600"]');
  await drink.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();

  await expect(page.locator("#deliveryPlanPanel")).toBeVisible();
  await expect(page.locator('input[name="deliveryPlan"][value="together"]')).toBeChecked();
  await expect(page.locator("#singleFulfillmentGroup")).toBeVisible();
  await expect(page.locator("#splitDeliveryFields")).toBeHidden();
  await expectCheckoutDatesContained(page, ["requestedDate"]);

  await page.locator('input[name="deliveryPlan"][value="split"]').check();
  await expect(page.locator("#singleFulfillmentGroup")).toBeHidden();
  await expect(page.locator("#singleDateGroup")).toBeHidden();
  await expect(page.locator("#splitDeliveryFields")).toBeVisible();
  await expect(page.locator("#splitDeliveryFields")).toHaveCSS("padding-top", "0px");
  await expect(page.locator("#splitDeliveryFields")).toHaveCSS("padding-bottom", "0px");
  await expect(page.locator("#immediateItemSummary")).toContainText("Agua mineral Minalba");
  await expect(page.locator("#preparedItemSummary")).toContainText("Torta de");
  await expect(page.locator("#immediateRequestedDate")).toHaveAttribute("min", /\d{4}-\d{2}-\d{2}/);
  await expect(page.locator("#preparedRequestedDate")).toHaveAttribute("min", /\d{4}-\d{2}-\d{2}/);
  await expectCheckoutDatesContained(page, ["immediateRequestedDate", "preparedRequestedDate"]);
  await page.locator("#immediateRequestedDate").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("calendarios-pedido-dividido-movil.png"), fullPage: false });

  await page.locator("#customerName").fill("Andrea Pérez");
  await page.locator("#customerPhone").fill("0412 000 0000");
  await page.locator("#immediateFulfillment").selectOption("pickup");
  await page.locator("#preparedFulfillment").selectOption("delivery");
  await page.locator("#preparedAddress").fill("Dirección de prueba");
  await page.locator("#paymentMethod").selectOption({ label: "Pago Móvil" });
  await page.locator('input[name="birthdayCandle"][value="no"]').check();
  await page.locator('input[name="hasAllergies"][value="no"]').check();
  await page.locator('#checkoutForm button[type="submit"]').click();

  const message = await page.evaluate(() => window.__copiedOrder);
  expect(message).toContain("*Primera entrega · Productos disponibles primero*");
  expect(message).toContain("Agua mineral Minalba");
  expect(message).toContain("*Segunda entrega · Productos con preparación*");
  expect(message).toContain("• Modalidad: Delivery en todo Carabobo (costo confirmado por WhatsApp)");
  expect(message).toContain("• Dirección: Dirección de prueba");
  expect(message).not.toContain("Costo del segundo delivery");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.locator("#deliveryPlanPanel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("pedido-mixto-dividido-movil.png"), fullPage: false });

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => page.locator("#splitDeliveryFields").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length)).toBe(2);
  await expect(page.locator("#splitDeliveryFields")).toHaveCSS("padding", "0px");
  await expectCheckoutDatesContained(page, ["immediateRequestedDate", "preparedRequestedDate"]);
  await page.locator("#deliveryPlanPanel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("pedido-mixto-dividido-escritorio.png"), fullPage: false });
});

test("una personalización vacía no agrega instrucciones al pedido", async ({ page }) => {
  await openPreview(page);
  await page.waitForLoadState("networkidle");
  const availableCake = page.locator('[data-category="cakes"]').filter({ has: page.locator(".add") }).first();
  await openProductCard(page, availableCake);
  await availableCake.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  await page.locator("#customerName").fill("Andrea Pérez");
  await page.locator("#customerPhone").fill("0412 000 0000");
  await page.locator("#requestedDate").fill(await page.locator("#requestedDate").getAttribute("min"));
  await page.locator("#paymentMethod").selectOption({ label: "Pago Móvil" });
  await page.locator('input[name="birthdayCandle"][value="no"]').check();
  await page.locator('input[name="hasAllergies"][value="yes"]').check();
  await page.locator('input[name="allergens"][value="Celíaco"]').check();
  await page.locator("#crossContamination").check();
  await expect(page.locator(".item-allergy-field")).not.toHaveAttribute("open", "");
  await page.locator('#checkoutForm button[type="submit"]').click();
  const message = await page.evaluate(() => window.__copiedOrder);
  expect(message).toContain("Condiciones, alergias o intolerancias: Celíaco");
  expect(message).not.toContain("INSTRUCCIONES POR PRODUCTO");
});

test("el checkout de escritorio aprovecha el ancho sin desbordar", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPreview(page);
  await page.waitForLoadState("networkidle");
  const availableCake = page.locator('[data-category="cakes"]').filter({ has: page.locator(".add") }).first();
  await openProductCard(page, availableCake);
  await availableCake.locator(".product-back .add").click();
  const drink = await openProductCard(page, '[data-product-id="agua-minalba-600"]');
  await drink.locator(".product-back .add").click();
  await closeProductCard(page);
  await page.locator("#cartButton").click();
  await page.locator("#continueCheckout").click();
  await expect(page.locator("#checkoutForm")).toBeVisible();
  await page.waitForTimeout(500);

  const layout = await page.locator("#drawer").evaluate(drawer => {
    const form = drawer.querySelector("#checkoutForm");
    const grid = drawer.querySelector(".form-grid");
    return {
      viewport: window.innerWidth,
      drawerWidth: drawer.getBoundingClientRect().width,
      drawerScrollWidth: drawer.scrollWidth,
      formWidth: form.getBoundingClientRect().width,
      formScrollWidth: form.scrollWidth,
      columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length
    };
  });
  expect(layout.drawerWidth).toBe(620);
  expect(layout.drawerWidth).toBeLessThan(layout.viewport);
  expect(layout.drawerScrollWidth).toBeLessThanOrEqual(layout.drawerWidth);
  expect(layout.formScrollWidth).toBeLessThanOrEqual(layout.formWidth);
  expect(layout.columns).toBe(2);

  await page.locator('#checkoutForm button[type="submit"]').click();
  await expect(page.locator("#checkoutValidation")).toContainText("Nombre y apellido");
  await expect(page.locator("#customerName")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#customerPhone")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#checkoutPreparationGuide")).toContainText("Puede pedirse para el mismo día");
  await expect(page.locator("#checkoutPreparationGuide")).toContainText("Mínimo 2 días de preparación");
  await page.locator('input[name="hasAllergies"][value="yes"]').check();
  await expect(page.locator(".item-allergy-field")).toHaveCount(1);
  await expect(page.locator(".item-allergy-field")).not.toHaveAttribute("open", "");
  await expect(page.locator("#allergyItemNotes")).not.toContainText("Agua mineral Minalba");
  await page.screenshot({ path: testInfo.outputPath("checkout-escritorio-compacto.png"), fullPage: false });
});

test("el panel administra sabores especiales en tarjetas compactas y conserva el checkout", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await expect(page.locator("#fonkiesEditor .builder-settings")).not.toHaveAttribute("open", "");
  const readFlavorLayout = () => page.locator("#fonkiesEditor").evaluate(editor => {
    const cards = [...editor.querySelectorAll(".flavor-row")];
    const columns = getComputedStyle(editor.querySelector(".flavor-admin-list")).gridTemplateColumns.split(" ").length;
    return {
      columns,
      shortestCard: Math.min(...cards.map(card => card.getBoundingClientRect().height)),
      readableCards: cards.every(card => {
        const rect = card.getBoundingClientRect();
        const copy = card.querySelector(".flavor-copy").getBoundingClientRect();
        const name = card.querySelector("h3");
        const actions = card.querySelector(".row-actions").getBoundingClientRect();
        const inside = box => box.left >= rect.left - 1 && box.right <= rect.right + 1
          && box.top >= rect.top - 1 && box.bottom <= rect.bottom + 1;
        return card.scrollWidth <= card.clientWidth + 1 && card.scrollHeight <= card.clientHeight + 1
          && Number.parseFloat(getComputedStyle(name).fontSize) >= 13
          && name.scrollWidth <= name.clientWidth + 1 && name.scrollHeight <= name.clientHeight + 1
          && inside(copy) && inside(actions) && copy.right <= actions.left + 1
          && [...card.querySelectorAll(".row-actions button")].every(button => {
            const box = button.getBoundingClientRect();
            return box.width >= 44 && box.height >= 44 && inside(box);
          });
      }),
      fitsViewport: document.documentElement.scrollWidth <= window.innerWidth
    };
  });
  const compactLayout = await readFlavorLayout();
  expect(compactLayout.columns).toBe(1);
  expect(compactLayout.shortestCard).toBeGreaterThanOrEqual(110);
  expect(compactLayout.readableCards).toBe(true);
  expect(compactLayout.fitsViewport).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("fonkies-admin-compacto-movil.png"), fullPage: false });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => page.locator("#fonkiesEditor .flavor-admin-list").evaluate(list => getComputedStyle(list).gridTemplateColumns.split(" ").length)).toBe(3);
  const desktopLayout = await readFlavorLayout();
  expect(desktopLayout.readableCards).toBe(true);
  expect(desktopLayout.fitsViewport).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("fonkies-admin-compacto-escritorio.png"), fullPage: false });
  await page.locator("#fonkiesEditor .builder-settings summary").click();
  await page.locator('#fonkiesEditor [data-builder-field="singlePrice"]').fill("16");
  await page.locator('#fonkiesEditor [data-builder-field="promo"]').check();
  await page.getByRole("button", { name: "Guardar Fonkies" }).click();

  await page.goto("/");
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const firstPlus = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await firstPlus.click();
  await expect(page.locator("#fonkieTotal")).toContainText("16,00");
  await page.locator("#addFonkieBox").click();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item")).toContainText("Caja de 4 Fonkies");
});

test("los filtros muestran los productos sin barras desplegables", async ({ page }, testInfo) => {
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  await openPreview(page);
  await expect(page.locator(".filters .filter")).toHaveText([
    "Ver todo",
    "Promo del día",
    "Stock de hoy",
    "Fonkies · Galletas",
    "Fomb · Bombones",
    "Marquesas",
    "Foncake · Tortas completas",
    "Salado",
    "Bebida",
    "Bottega"
  ]);
  const cakes = page.locator('.catalog-group[data-catalog-group="cakes"]');
  const fonkies = page.locator('.catalog-group[data-catalog-group="fonkies"]');
  await expect(page.locator(".catalog-group > summary")).toHaveCount(0);
  await expect(cakes).toBeVisible();
  await expect(fonkies).toBeVisible();
  await expect(page.getByRole("button", { name: "Ver todo" })).toHaveClass(/active/);
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await expect(fonkies.locator(".fonkie-builder")).toBeVisible();
  await expect(cakes).toBeHidden();
  await page.getByRole("button", { name: "Ver todo" }).click();
  await expect(cakes).toBeVisible();
  await expect(fonkies).toBeVisible();
  const standardFilterBorder = await page.getByRole("button", { name: "Salado" }).evaluate(button => getComputedStyle(button).borderTopColor);
  const dynamicFilterBorder = await page.getByRole("button", { name: "Promo del día" }).evaluate(button => getComputedStyle(button).borderTopColor);
  expect(dynamicFilterBorder).toBe(standardFilterBorder);
  await page.getByRole("button", { name: "Salado" }).click();
  const salado = page.locator('.catalog-group[data-catalog-group="salado"]');
  await expect(salado).toBeVisible();
  await expect(cakes).toBeHidden();
  await page.getByRole("button", { name: "Bottega", exact: true }).click();
  const bottega = page.locator('.catalog-group[data-catalog-group="bottega"]');
  await expect(bottega).toBeVisible();
  await expect(salado).toBeHidden();
  await expect(cakes).toBeHidden();
  const fitsMobileViewport = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fitsMobileViewport).toBe(true);
  await page.locator(".menu-intro").scrollIntoViewIfNeeded();
  await expect(page.locator(".menu-intro")).toHaveClass(/menu-intro-visible/);
  await expect(page.locator(".menu-section")).toHaveClass(/menu-entry-visible/);
  await expect(page.locator(".menu-title-letter")).toHaveCount(13);
  await expect(page.locator(".menu-title-letter").first()).toHaveCSS("animation-name", "menu-letter-rise");
  await expect(page.locator(".menu-title-letter").first()).toHaveCSS("opacity", "1");
  await expect(page.locator(".menu-title-letter").first()).toHaveCSS("filter", "none");
  await bottega.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("catalogo-movil.png"), fullPage: false });
  expect(browserErrors).toEqual([]);
});

test("los filtros cambian de categoría al instante y mantienen un placeholder estable", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({width:390,height:844});
  await stubNonessentialImages(page, expectedBottegaProducts.map(product => product.image));
  let releaseImage;
  let requestStarted = false;
  let bottegaRequests = 0;
  const gate = new Promise(resolve => { releaseImage = resolve; });
  const bottegaImageRoute = "**/assets/bottega/**";
  await page.route(bottegaImageRoute, async route => {
    bottegaRequests += 1;
    if (route.request().url().endsWith("de-cecco-tortiglioni-fontana.jpg")) {
      requestStarted = true;
      await gate;
    }
    await route.continue();
  });

  try {
    await openPreview(page);
    const filter = page.getByRole("button", {name:"Bottega",exact:true});
    const card = page.locator('.product[data-product-id="bottega-de-cecco-tortiglioni"]');
    await expect(card).toHaveClass(/product-flip-ready/, { timeout:30_000 });
    await filter.hover();
    await filter.focus();
    await page.waitForTimeout(120);
    // Native lazy loading may prefetch images on its own; hovering must not
    // change the selected category or start a blocking filter transition.
    await expect(filter).not.toHaveAttribute("aria-busy", /.+/);
    await expect(page.getByRole("button", {name:"Ver todo"})).toHaveClass(/active/);

    const cakesFilter = page.getByRole("button", {name:"Foncake · Tortas completas", exact:true});
    await cakesFilter.click();
    await expect(cakesFilter).not.toHaveAttribute("aria-busy", /.+/);

    await filter.click();
    await expect.poll(() => requestStarted, { timeout:30_000 }).toBe(true);
    const image = card.locator(".product-front .product-media img");
    const bottegaGroup = page.locator('.catalog-group[data-catalog-group="bottega"]');
    await expect(filter).not.toHaveAttribute("aria-busy", /.+/);
    await expect(page.locator('.catalog-group[data-catalog-group="cakes"]')).toBeHidden();
    await expect(bottegaGroup).toBeVisible();
    await expect(image).toHaveAttribute("loading", "eager");
    await expect.poll(() => bottegaRequests, { timeout:30_000 }).toBeGreaterThanOrEqual(2);
    expect(await bottegaGroup.locator('img[loading="eager"]').count()).toBeLessThanOrEqual(2);
    await expect(image).toHaveClass(/catalog-image-pending/);
    const loadingPaint = await image.evaluate(element => {
      const media = element.closest(".product-media");
      return {
        opacity:getComputedStyle(element).opacity,
        backgroundImage:getComputedStyle(media).backgroundImage,
        cardTransformStyle:getComputedStyle(element.closest(".product-flip-ready")).transformStyle,
        galleryWillChange:getComputedStyle(document.querySelector(".fonkie-gallery-card")).willChange
      };
    });
    expect(loadingPaint.opacity).toBe("0");
    expect(loadingPaint.backgroundImage).toContain("linear-gradient");
    expect(loadingPaint.cardTransformStyle).toBe("flat");
    expect(loadingPaint.galleryWillChange).toBe("auto");
    releaseImage();
    await expect(filter).not.toHaveAttribute("aria-busy", /.+/);
    await expect(bottegaGroup).toBeVisible();
    await expect(image).toHaveAttribute("loading", "lazy");
    await expect(bottegaGroup.locator('img[loading="eager"]')).toHaveCount(0);
    await expect.poll(() => image.evaluate(element => ({
      pending:element.classList.contains("catalog-image-pending"),
      ready:element.complete && element.naturalWidth > 0
    }))).toEqual({pending:false,ready:true});
  } finally {
    releaseImage?.();
    await page.unroute(bottegaImageRoute);
  }
});

test("Elige tu antojo anima con opacidad y desplazamiento en móvil y escritorio", async ({ page }) => {
  test.setTimeout(120_000);
  await stubNonessentialImages(page);
  const expectStaticTitle = async ({ viewport, reducedMotion }) => {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize(viewport);
    await openPreview(page);
    const intro = page.locator(".menu-intro");
    const firstLetter = intro.locator(".menu-title-letter").first();
    await expect(intro.locator(".menu-title-letter")).toHaveCount(13, { timeout: 30_000 });
    await expect(intro).not.toHaveClass(/menu-intro-animate/);
    await expect(firstLetter).toHaveCSS("animation-name", "none");
    await expect(firstLetter).toHaveCSS("opacity", "1");
    await expect(firstLetter).toHaveCSS("transform", "none");
    await expect(firstLetter).toHaveCSS("filter", "none");
    expect(await intro.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    await intro.scrollIntoViewIfNeeded();
    await expect(intro).toHaveClass(/menu-intro-visible/);
    await expect(firstLetter).toHaveCSS("animation-name", "none");
    await expect(firstLetter).toHaveCSS("opacity", "1");
    await expect(firstLetter).toHaveCSS("transform", "none");
    await expect(firstLetter).toHaveCSS("filter", "none");
    expect(await intro.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
  };

  await expectStaticTitle({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await expectStaticTitle({ viewport: { width: 1366, height: 900 }, reducedMotion: "reduce" });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const width of [320, 375, 390, 430, 700, 701, 768, 900, 960, 961, 1024, 1280, 1366, 1440, 1920]) {
    const height = width === 320 ? 568 : width === 375 ? 812 : width === 390 ? 844 : width === 430 ? 932 : 900;
    await page.setViewportSize({ width, height });
    await openPreview(page);
    await page.evaluate(() => document.fonts?.ready);
    const intro = page.locator(".menu-intro");
    const title = intro.locator("h2");
    const firstLetter = intro.locator(".menu-title-letter").first();
    await expect(intro.locator(".menu-title-letter")).toHaveCount(13, { timeout: 30_000 });
    await expect(intro).toHaveClass(/menu-intro-animate/);
    await expect(intro).not.toHaveClass(/menu-intro-visible/);
    await expect(firstLetter).toHaveCSS("opacity", "0");
    await expect(firstLetter).not.toHaveCSS("transform", "none");
    await expect(firstLetter).toHaveCSS("filter", "none");

    const layout = await title.evaluate(element => {
      const box = element.getBoundingClientRect();
      const words = [...element.querySelectorAll(".menu-title-word")]
        .map(word => word.getBoundingClientRect());
      const style = getComputedStyle(element);
      return {
        text: element.textContent.replace(/\s+/g, " ").trim(),
        wordTops: words.map(word => word.top - box.top),
        width: box.width,
        height: box.height,
        lineHeight: parseFloat(style.lineHeight),
        contentFits: element.scrollWidth <= element.clientWidth + 1,
        insideViewport: box.left >= -1 && box.right <= window.innerWidth + 1,
        documentFits: document.documentElement.scrollWidth <= window.innerWidth
      };
    });
    expect(layout.text).toBe("Elige tu antojo");
    expect(layout.wordTops).toHaveLength(3);
    if (width >= 701) {
      expect(Math.max(...layout.wordTops) - Math.min(...layout.wordTops), `una sola línea a ${width}px`).toBeLessThanOrEqual(1);
      expect(layout.height, `alto de una sola línea a ${width}px`).toBeLessThanOrEqual(layout.lineHeight + 2);
    }
    expect(layout.contentFits, `contenido del título a ${width}px`).toBe(true);
    expect(layout.insideViewport, `título dentro del viewport a ${width}px`).toBe(true);
    expect(layout.documentFits, `documento sin overflow a ${width}px`).toBe(true);

    await page.addStyleTag({
      content: ".menu-intro.menu-intro-visible .menu-title-letter{animation-play-state:paused!important}"
    });
    await intro.scrollIntoViewIfNeeded();
    await expect(intro).toHaveClass(/menu-intro-visible/);
    await expect(firstLetter).toHaveCSS("animation-name", "menu-letter-rise");
    const motion = await firstLetter.evaluate(element => {
      const animation = element.getAnimations().find(candidate => candidate.effect?.target === element);
      const frames = animation?.effect?.getKeyframes?.() || [];
      const readPresentation = () => {
        const style = getComputedStyle(element);
        const matrix = style.transform === "none" ? null : new DOMMatrixReadOnly(style.transform);
        return {
          opacity: Number(style.opacity),
          filter: style.filter,
          matrix: matrix && { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d, e: matrix.e, f: matrix.f }
        };
      };
      const timing = animation?.effect?.getComputedTiming?.();
      if (animation && timing) animation.currentTime = Number(timing.delay || 0) + (Number(timing.activeDuration || 0) * .35);
      const midpoint = readPresentation();
      if (animation && timing) animation.currentTime = Number(timing.delay || 0) + Number(timing.activeDuration || 0);
      const endpoint = readPresentation();
      return {
        animationCount: element.getAnimations().length,
        midpoint,
        endpoint,
        frames: frames.map(frame => ({
          opacity: frame.opacity,
          transform: frame.transform,
          filter: frame.filter
        }))
      };
    });
    expect(motion.animationCount, `animación activa a ${width}px`).toBeGreaterThan(0);
    expect(motion.frames.some(frame => Number(frame.opacity) === 0), `entrada opaca a ${width}px`).toBe(true);
    expect(motion.frames.some(frame => Number(frame.opacity) === 1), `salida visible a ${width}px`).toBe(true);
    expect(motion.frames.some(frame => /translate|matrix/i.test(String(frame.transform || ""))), `desplazamiento a ${width}px`).toBe(true);
    expect(motion.frames.every(frame => !/blur/i.test(String(frame.filter || ""))), `sin blur a ${width}px`).toBe(true);
    expect(motion.midpoint.opacity, `opacidad intermedia a ${width}px`).toBeGreaterThan(0);
    expect(motion.midpoint.opacity, `opacidad intermedia a ${width}px`).toBeLessThan(1);
    expect(motion.midpoint.filter).toBe("none");
    expect(motion.midpoint.matrix).toMatchObject({ a: 1, b: 0, c: 0, d: 1, e: 0 });
    expect(motion.midpoint.matrix.f, `translateY intermedio a ${width}px`).toBeGreaterThan(0);
    expect(motion.endpoint.opacity).toBe(1);
    expect(motion.endpoint.filter).toBe("none");
    expect(Math.abs(motion.endpoint.matrix?.f || 0), `translateY final a ${width}px`).toBeLessThanOrEqual(.01);

    const animatedLayout = await title.evaluate(element => {
      const box = element.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        wordTops: [...element.querySelectorAll(".menu-title-word")].map(word => word.getBoundingClientRect().top - box.top),
        documentFits: document.documentElement.scrollWidth <= window.innerWidth
      };
    });
    expect(Math.abs(animatedLayout.width - layout.width), `ancho estable durante la animación a ${width}px`).toBeLessThanOrEqual(1);
    expect(Math.abs(animatedLayout.height - layout.height), `alto estable durante la animación a ${width}px`).toBeLessThanOrEqual(1);
    animatedLayout.wordTops.forEach((top, index) => {
      expect(Math.abs(top - layout.wordTops[index]), `línea estable durante la animación a ${width}px`).toBeLessThanOrEqual(1);
    });
    expect(animatedLayout.documentFits, `sin overflow durante la animación a ${width}px`).toBe(true);
  }
});

test("Elige tu antojo vuelve a animarse desde Menú en móvil y escritorio", async ({ page }) => {
  await stubNonessentialImages(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const viewport of [{ width:390, height:844 }, { width:1366, height:900 }]) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    const intro = page.locator(".menu-intro");
    const firstLetter = intro.locator(".menu-title-letter").first();
    const menuLink = page.locator("#nav").getByRole("link", { name:"Menú", exact:true });
    await menuLink.click();
    await expect(intro).toHaveClass(/menu-intro-visible/);
    await expect(firstLetter).toHaveCSS("opacity", "1", { timeout: 3000 });
    await page.evaluate(() => window.scrollTo({ top:0, behavior:"instant" }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.addStyleTag({
      content: ".menu-intro.menu-intro-visible .menu-title-letter{animation-play-state:paused!important}"
    });
    await menuLink.evaluate(link => {
      window.__fontanaBlockMenuNavigation = event => event.preventDefault();
      link.addEventListener("click", window.__fontanaBlockMenuNavigation);
    });
    await menuLink.click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    await expect(intro).not.toHaveClass(/menu-intro-visible/);
    await menuLink.evaluate(link => {
      link.removeEventListener("click", window.__fontanaBlockMenuNavigation);
      delete window.__fontanaBlockMenuNavigation;
    });
    await intro.scrollIntoViewIfNeeded();
    await expect(intro).toHaveClass(/menu-intro-visible/);
    await expect(firstLetter).toHaveCSS("animation-name", "menu-letter-rise");
    await expect(firstLetter).toHaveCSS("animation-play-state", "paused");
    await expect(firstLetter).toHaveCSS("opacity", "0");
  }
});

test("Elige tu antojo espera a entrar tras ampliar una ventana móvil", async ({ page }) => {
  await stubNonessentialImages(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const intro = page.locator(".menu-intro");
  const firstLetter = intro.locator(".menu-title-letter").first();
  await expect(intro).toHaveClass(/menu-intro-animate/);
  await expect(intro).not.toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("opacity", "0");

  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(intro).toHaveClass(/menu-intro-animate/);
  await expect(intro).not.toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("opacity", "0");
  await page.addStyleTag({
    content: ".menu-intro.menu-intro-visible .menu-title-letter{animation-play-state:paused!important}"
  });
  await intro.scrollIntoViewIfNeeded();
  await expect(intro).toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("animation-name", "menu-letter-rise");
  await expect(firstLetter).toHaveCSS("animation-play-state", "paused");
  await expect(firstLetter).toHaveCSS("opacity", "0");
});

test("Elige tu antojo conserva el replay sin IntersectionObserver", async ({ page }) => {
  await stubNonessentialImages(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, "IntersectionObserver", { configurable:true, value:undefined });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const intro = page.locator(".menu-intro");
  const firstLetter = intro.locator(".menu-title-letter").first();
  const menuLink = page.locator("#nav").getByRole("link", { name:"Menú", exact:true });
  await expect(intro).toHaveClass(/menu-intro-animate/);
  await expect(intro).not.toHaveClass(/menu-intro-visible/);
  await menuLink.click();
  await expect(intro).toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("opacity", "1", { timeout:3000 });

  await page.evaluate(() => window.scrollTo({ top:0, behavior:"instant" }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.addStyleTag({
    content: ".menu-intro.menu-intro-visible .menu-title-letter{animation-play-state:paused!important}"
  });
  await menuLink.evaluate(link => {
    window.__fontanaBlockMenuNavigation = event => event.preventDefault();
    link.addEventListener("click", window.__fontanaBlockMenuNavigation);
  });
  await menuLink.click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  await expect(intro).not.toHaveClass(/menu-intro-visible/);
  await menuLink.evaluate(link => {
    link.removeEventListener("click", window.__fontanaBlockMenuNavigation);
    delete window.__fontanaBlockMenuNavigation;
  });
  await intro.scrollIntoViewIfNeeded();
  await expect(intro).toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("animation-name", "menu-letter-rise");
  await expect(firstLetter).toHaveCSS("animation-play-state", "paused");
  await expect(firstLetter).toHaveCSS("opacity", "0");
});

test("Elige tu antojo respeta un cambio dinámico a movimiento reducido", async ({ page }) => {
  await stubNonessentialImages(page);
  await page.emulateMedia({ reducedMotion:"no-preference" });
  await page.setViewportSize({ width:390, height:844 });
  await openPreview(page);
  const intro = page.locator(".menu-intro");
  const firstLetter = intro.locator(".menu-title-letter").first();
  const menuLink = page.locator("#nav").getByRole("link", { name:"Menú", exact:true });
  await menuLink.click();
  await expect(intro).toHaveClass(/menu-intro-visible/);
  await page.emulateMedia({ reducedMotion:"reduce" });
  await expect(intro).not.toHaveClass(/menu-intro-animate/);
  await expect(intro).toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("animation-name", "none");
  await expect(firstLetter).toHaveCSS("opacity", "1");
  await menuLink.click();
  await expect(intro).not.toHaveClass(/menu-intro-animate/);
  await expect(intro).toHaveClass(/menu-intro-visible/);
  await expect(firstLetter).toHaveCSS("animation-name", "none");
  await expect(firstLetter).toHaveCSS("opacity", "1");
});

test("el bloque negro fue eliminado y el footer centra la marca", async ({ page }) => {
  await openPreview(page);
  await expect(page.locator(".pillars")).toHaveCount(0);
  await expect(page.locator("footer .footer-brand")).toHaveCSS("text-align", "center");
  await expect(page.locator(".hero-logo")).toBeVisible();
  await expect(page.locator(".nav .brand-seal")).toHaveCount(1);
  await expect(page.locator(".nav .brand-symbol, .nav .brand-wordmark")).toHaveCount(0);
  await expect(page.locator("#cartButton .cart-bag-icon")).toBeVisible();
  await page.locator("img").evaluateAll(images => images.forEach(image => {
    image.loading = "eager";
  }));
  await expect.poll(async () => page.locator("img").evaluateAll(images => images.filter(image => !image.complete).length)).toBe(0);
  const brokenImages = await page.locator("img").evaluateAll(images => images.filter(image => !image.naturalWidth).map(image => image.getAttribute("src")));
  expect(brokenImages).toEqual([]);
});

test("el sello principal se recupera si su primera descarga se interrumpe", async ({ page }) => {
  let requests = 0;
  await page.route(/\/assets\/fontana-seal-transparent\.png(?:\?.*)?$/, route => {
    requests += 1;
    if (requests === 1) return route.abort("connectionreset");
    return route.continue();
  });

  await openPreview(page);
  const seal = page.locator(".nav .brand-seal");
  await expect.poll(() => seal.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  expect(requests).toBeGreaterThanOrEqual(2);
  await expect(seal).toHaveAttribute("src", /fontana-retry=1/);
});

test("la experiencia cierra el espacio y el footer queda compacto en dos columnas móviles", async ({ page }) => {
  const viewports = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 640, height: 900 },
    { width: 641, height: 900 },
    { width: 768, height: 1024 },
    { width: 1366, height: 900 }
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await openPreview(page);
    await page.evaluate(() => document.fonts?.ready);

    const layout = await page.evaluate(() => {
      const box = element => {
        const bounds = element.getBoundingClientRect();
        return {
          top: bounds.top,
          bottom: bounds.bottom,
          left: bounds.left,
          right: bounds.right,
          width: bounds.width,
          height: bounds.height
        };
      };
      const footer = document.querySelector("footer");
      const grid = footer.querySelector(".footer-grid");
      const brand = footer.querySelector(".footer-brand");
      const groups = [...grid.children].filter(element => !element.classList.contains("footer-brand"));
      const footerBounds = box(footer);
      const visibleDescendants = [...footer.querySelectorAll("a, span, p, .footer-title")].filter(element => {
        const bounds = element.getBoundingClientRect();
        return bounds.width > 0 && bounds.height > 0 && getComputedStyle(element).display !== "none";
      });
      const outside = visibleDescendants.filter(element => {
        const bounds = box(element);
        return bounds.left < footerBounds.left - 1 || bounds.right > footerBounds.right + 1;
      });
      const experience = box(document.querySelector(".experience-banner"));
      const quote = box(document.querySelector(".experience-copy blockquote"));
      const story = box(document.querySelector("#historia"));
      const storyCopy = box(document.querySelector("#historia .story-copy"));
      const storyEyebrow = box(document.querySelector("#historia .story-copy .eyebrow"));
      return {
        columnCount: getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length,
        brand: box(brand),
        brandColumn: getComputedStyle(brand).gridColumn,
        groups: groups.map(box),
        footerHeight: footerBounds.height,
        footerOverflow: footer.scrollWidth > footer.clientWidth + 1 || footer.scrollHeight > footer.clientHeight + 1,
        outside: outside.map(element => element.textContent.trim()),
        documentOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        experienceToStory: story.top - experience.bottom,
        experienceToStoryCopy: storyCopy.top - experience.bottom,
        quoteToStoryEyebrow: storyEyebrow.top - quote.bottom
      };
    });

    const desktop = viewport.width > 960;
    expect(layout.columnCount).toBe(desktop ? 3 : 2);
    expect(layout.experienceToStory).toBeGreaterThanOrEqual(15);
    expect(layout.experienceToStory).toBeLessThanOrEqual(40);
    expect(layout.experienceToStoryCopy).toBeGreaterThanOrEqual(40);
    expect(layout.experienceToStoryCopy).toBeLessThanOrEqual(95);
    expect(layout.quoteToStoryEyebrow).toBeGreaterThanOrEqual(45);
    expect(layout.quoteToStoryEyebrow).toBeLessThanOrEqual(125);
    expect(layout.footerOverflow).toBe(false);
    expect(layout.documentOverflow).toBe(false);
    expect(layout.outside).toEqual([]);
    expect(Math.abs(layout.groups[0].top - layout.groups[1].top)).toBeLessThanOrEqual(1);
    expect(layout.groups[0].right).toBeLessThanOrEqual(layout.groups[1].left);

    if (desktop) {
      expect(layout.brandColumn).toBe("auto");
      expect(Math.abs(layout.brand.top - layout.groups[0].top)).toBeLessThanOrEqual(1);
      expect(layout.footerHeight).toBeLessThan(500);
    } else {
      expect(layout.brandColumn).toBe("1 / -1");
      expect(layout.brand.bottom).toBeLessThan(layout.groups[0].top);
      expect(layout.footerHeight).toBeLessThan(viewport.width <= 640 ? 650 : 700);
    }
  }
});

test("WhatsApp queda próximo y alineado con el menú en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  const whatsapp = page.locator("#whatsappChatLink");
  const menu = page.locator("#cartButton");
  const [whatsappBox, menuBox] = await Promise.all([whatsapp.boundingBox(), menu.boundingBox()]);
  expect(whatsappBox).not.toBeNull();
  expect(menuBox).not.toBeNull();
  expect(menuBox.x - (whatsappBox.x + whatsappBox.width)).toBeLessThanOrEqual(3);
  expect(Math.abs((whatsappBox.y + whatsappBox.height / 2) - (menuBox.y + menuBox.height / 2))).toBeLessThanOrEqual(1);
});

test("Layer Cake se consulta por WhatsApp sin precio inventado ni carrito", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.getByRole("button", { name: "Foncake · Tortas" }).click();
  const layerCake = page.locator('[data-product-id="layer-cake"]');
  await expect(layerCake).toBeVisible();
  await expect(layerCake.getByRole("heading")).toHaveText("Layer Cake · Torta en capas");
  await expect(layerCake.locator(".price")).toHaveText("Cotizar");
  await expect(layerCake.locator("img")).toHaveAttribute("src", "assets/layer-cake-fontana-pro.webp");
  await expect(layerCake.locator(".product-safety")).toHaveCount(0);
  await expect(layerCake.locator(".add")).toHaveCount(0);
  await openProductCard(page, layerCake);
  const quote = layerCake.getByRole("link", { name: "Consultar Layer Cake · Torta en capas por WhatsApp" });
  await expect(quote).toHaveAttribute("href", /https:\/\/wa\.me\/584244350800\?text=/);
  await expect(quote).toHaveAttribute("target", "_blank");
  const quoteFitsCard = await layerCake.evaluate(card => {
    const cardBounds = card.getBoundingClientRect();
    const quoteBounds = card.querySelector(".product-quote").getBoundingClientRect();
    return quoteBounds.left >= cardBounds.left && quoteBounds.right <= cardBounds.right;
  });
  expect(quoteFitsCard).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("la torta personalizada usa la foto original y la experiencia muestra la caja con bordes fundidos", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPreview(page);
  await page.getByRole("button", { name: "Foncake · Tortas" }).click();
  const customCake = page.locator('[data-product-id="torta-personalizada"]');
  await expect(customCake).toBeVisible();
  await expect(customCake.getByRole("heading")).toHaveText("Torta completa personalizada");
  await expect(customCake.locator("img")).toHaveAttribute("src", "assets/torta-personalizada-fontana-pro-v2.jpg");
  await expect(customCake.locator(".price")).toHaveText("Cotizar");
  await openProductCard(page, customCake);
  await expect(customCake.getByRole("link", { name: "Consultar Torta completa personalizada por WhatsApp" })).toBeVisible();

  const experience = page.locator(".experience-banner");
  await expect(experience.locator("img")).toHaveAttribute("src", "assets/caja-experiencia-fontana-original.jpg");
  await expect(experience).toContainText("Abre la caja, cierra los ojos y disfruta el verdadero sabor de Fontana");
  await expect(experience.locator("img")).toHaveCSS("mask-image", /linear-gradient\(to right/);
  await expect(experience.locator("img")).toHaveCSS("mask-composite", /intersect/);
  const experienceToStoryGap = await page.evaluate(() => {
    const experienceBounds = document.querySelector(".experience-banner").getBoundingClientRect();
    const storyBounds = document.querySelector(".story-copy").getBoundingClientRect();
    return storyBounds.top - experienceBounds.bottom;
  });
  expect(experienceToStoryGap).toBeLessThanOrEqual(60);
  expect(experienceToStoryGap).toBeGreaterThanOrEqual(40);

  const founder = page.locator(".founder-note");
  await expect(founder).toContainText("El rostro detrás de Fontana");
  await expect(founder.locator("img")).toHaveAttribute("src", "assets/fundadora-fontana-editorial-v2.jpg");
  await expect(founder.locator("img")).toHaveAttribute("alt", "Dueña y creadora de Fontana");
  expect((await founder.locator(".founder-portrait").boundingBox())?.width).toBeGreaterThanOrEqual(146);
  const locationDivider = await page.locator(".story + .location").evaluate(element => {
    const divider = getComputedStyle(element, "::before");
    return { color: divider.backgroundColor, height: divider.height };
  });
  expect(locationDivider).toEqual({ color: "rgba(217, 174, 220, 0.22)", height: "1px" });
});

test("el menú permanece visible y la ubicación solo indica Mañongo", async ({ page }, testInfo) => {
  await openPreview(page);
  const nav = page.locator("#nav");
  await expect(nav.getByRole("link", { name: "Menú", exact: true })).toBeVisible();
  const fitLink = nav.getByRole("link", { name: "¿Es para ti?", exact: true });
  await expect(fitLink).toBeVisible();
  await expect(nav.getByRole("link", { name: "Reseñas", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Ubicación", exact: true })).toBeVisible();
  const whatsappLink = nav.getByRole("link", { name: "Hablar con Fontana por WhatsApp" });
  await expect(whatsappLink).toBeVisible();
  await expect(whatsappLink).toHaveAttribute("href", "https://wa.me/584244350800");
  await expect(whatsappLink).toHaveAttribute("target", "_blank");
  await expect(whatsappLink.locator(".whatsapp-icon")).toBeVisible();
  await expect(page.locator("#cartCount")).toHaveText("0");
  await expect(page.locator("#ubicacion h2")).toHaveText("Mañongo.");
  await expect(page.locator("#ubicacion .eyebrow")).toHaveCSS("color", "rgb(79, 22, 81)");
  await expect(page.locator("#ubicacion .location-copy p")).toHaveCSS("color", "rgb(79, 22, 81)");
  await expect(page.locator("#ubicacion .hours b").first()).toHaveCSS("color", "rgb(79, 22, 81)");
  await expect(page.locator("#ubicacion .hours span").first()).toHaveCSS("color", "rgb(79, 22, 81)");
  if (testInfo.project.name === "mobile") {
    const locationCard = page.locator("#ubicacion .location-card");
    await expect(locationCard).toHaveCSS("min-height", "0px");
    expect((await locationCard.boundingBox()).height).toBeLessThan(620);
  }
  await fitLink.click();
  await expect(page.locator("#para-ti")).toHaveAttribute("open", "");
  await expect(page.locator("#para-ti h2")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar ¿Es para ti?" }).click();
  await nav.getByRole("link", { name: "Ubicación", exact: true }).click();
  await page.locator("#ubicacion h2").scrollIntoViewIfNeeded();
  await expect(page.locator("#ubicacion h2")).toBeInViewport();
  const clearsFixedNav = await page.evaluate(() => document.querySelector("#ubicacion h2").getBoundingClientRect().top >= document.querySelector("#nav").getBoundingClientRect().bottom);
  expect(clearsFixedNav).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("ubicacion-movil.png"), fullPage: false });
});

test("un pedido con alergias queda marcado para revisión", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    window.__copiedOrder = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async message => { window.__copiedOrder = message; } }
    });
  });
  await openPreview(page);
  const cake = await openProductCard(page, '[data-id="pistacho"]');
  await cake.locator(".product-back .add").click();
  await fillCheckout(page, { allergies: true });
  for (const option of ["Diabético", "Celíaco", "Leche", "Lactosa"]) {
    await page.getByLabel(option, { exact: true }).check();
  }
  await page.locator('#checkoutForm button[type="submit"]').click();
  const message = await page.evaluate(() => window.__copiedOrder);
  expect(message).toContain("Condiciones, alergias o intolerancias:");
  expect(message).toContain("Diabético");
  expect(message).toContain("Celíaco");
  expect(message).toContain("Leche");
  expect(message).toContain("Lactosa");
  expect(message).toContain("Frutos secos");
  expect(message).toContain("Evitar frutos secos");
  expect(message).toContain("PENDIENTE DE REVISIÓN POR FONTANA");
});

test("revisión: conserva instrucciones al volver al carrito y omite la dirección al elegir pickup", async ({ page }) => {
  await openPreview(page);
  const cake = await openProductCard(page, '[data-id="pistacho"]');
  await cake.locator(".product-back .add").click();
  await fillCheckout(page, { allergies:true });
  await page.locator("#fulfillment").selectOption("delivery");
  await page.locator("#customerAddress").fill("Dirección de prueba");
  await page.locator("#fulfillment").selectOption("pickup");
  expect(await page.locator("#checkoutForm").evaluate(form => new FormData(form).get("address"))).toBeNull();
  await page.locator("#backToCart").click();
  await page.locator("#continueCheckout").click();
  await expect(page.locator('[name^="allergyNote:"]').first()).toHaveValue("Evitar frutos secos");
  await page.locator('#checkoutForm button[type="submit"]').click();
  await expect.poll(() => page.evaluate(() => window.__copiedOrder || "")).toContain("Evitar frutos secos");
  expect(await page.evaluate(() => window.__copiedOrder)).not.toContain("Dirección de prueba");
});

test("revisión: el formulario explica el campo pendiente y la alergia sin especificar", async ({ page }) => {
  await openPreview(page);
  const cake = await openProductCard(page, '[data-id="pistacho"]');
  await cake.locator(".product-back .add").click();
  await fillCheckout(page, { allergies:true });
  await page.locator("#customerName").fill("");
  await page.locator('#checkoutForm button[type="submit"]').click();
  await expect(page.locator("#checkoutValidation")).toBeVisible();
  await expect(page.locator("#checkoutValidation")).toContainText("Nombre y apellido");
  await page.locator("#customerName").fill("Cliente de prueba");
  await page.locator('input[name="allergens"][value="Frutos secos"]').uncheck();
  await page.locator('#checkoutForm button[type="submit"]').click();
  await expect(page.locator("#checkoutValidation")).toContainText("Especifica la condición");
});

test("SEO público es indexable y mantiene privado el panel", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Postres sin gluten y sin azúcar | Fontana");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /index,follow/);
  await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute("content", "P8eJAN1O83e_F3FfoQuvlA60BWmrvrYRkxTK9jUVHJo");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /sin gluten en Carabobo/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://fontanasingluten.com/");
  await expect(page.locator('link[rel="alternate"][hreflang="es-VE"]')).toHaveAttribute("href", "https://fontanasingluten.com/");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Postres sin gluten y sin azúcar | Fontana");
  await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute("content", "Postres sin gluten y sin azúcar | Fontana");
  await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute("content", "image/jpeg");
  await expect(page.locator("h1")).toContainText("Postres sin gluten y sin azúcar en Carabobo");

  const structuredData = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(structuredData["@graph"].some(item => item["@type"] === "WebSite" && item.name === "Fontana sin gluten")).toBe(true);
  expect(structuredData["@graph"].some(item => item["@type"] === "WebPage" && item.name === "Postres sin gluten y sin azúcar | Fontana")).toBe(true);
  expect(structuredData["@graph"].some(item => item["@type"] === "WebPage" && item.primaryImageOfPage?.width === 1448)).toBe(true);
  expect(structuredData["@graph"].some(item => item["@type"] === "Bakery" && item.address.addressLocality === "Mañongo")).toBe(true);

  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  const robotsText = await robots.text();
  expect(robotsText).toContain("Sitemap: https://fontanasingluten.com/sitemap.xml");
  expect(robotsText).toContain("Disallow: /admin/");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const sitemapText = await sitemap.text();
  expect(sitemapText).toContain("<loc>https://fontanasingluten.com/</loc>");
  expect(sitemapText).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
  expect(sitemapText).toContain("<image:loc>https://fontanasingluten.com/assets/pistacho-fontana-v4.webp</image:loc>");

  await page.goto("/admin/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("los accesos de iPhone diferencian la tienda del panel", async ({ page }) => {
  await page.goto("/");
  for (const size of [16, 32, 48]) {
    await expect(page.locator(`link[rel="icon"][sizes="${size}x${size}"]`)).toHaveAttribute("href", `assets/fontana-berenjena-${size}.png`);
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "assets/fontana-berenjena-180.png");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("sizes", "180x180");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "manifest.webmanifest");
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Fontana");

  await page.goto("/admin/");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /fontana-admin-icon\.png/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "manifest.webmanifest");
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Panel Fontana");
  expect(existsSync("assets/fontana-admin-icon.png")).toBe(true);
});

test("el panel centraliza cantidades privadas y pedidos reservados en móvil y escritorio", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Inventario", exact: true })).toBeVisible();
  expect(await page.locator("#inventoryList .inventory-row").count()).toBeGreaterThan(10);
  await expect(page.locator("#inventoryList")).toContainText("Control activo");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("inventario-central-movil.png"), fullPage: false });

  await page.getByRole("button", { name: "Pedidos", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pedidos", exact: true })).toBeVisible();
  await expect(page.locator("#ordersList")).toContainText("No hay pedidos en este estado");

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("inventario-central-escritorio.png"), fullPage: false });
});

test("las métricas de Pedidos abren la lista con el filtro correspondiente", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Pedidos", exact: true }).click();

  const cases = [
    ["Ver reservas activas", "active"],
    ["Ver confirmados", "confirmed"],
    ["Ver vencidos", "expired"],
    ["Ver pedidos registrados", "all"]
  ];
  for (const [name, value] of cases) {
    await page.locator("#orderSearch").fill("texto anterior");
    const card = page.getByRole("button", { name, exact: true });
    await card.click();
    await expect(page.locator("#orderStatusFilter")).toHaveValue(value);
    await expect(page.locator("#orderSearch")).toHaveValue("");
    await expect(page.locator(`#orderStats [data-order-filter="${value}"]`)).toHaveAttribute("aria-pressed", "true");
  }
  await page.screenshot({ path: testInfo.outputPath("pedidos-metricas-filtrables-movil.png"), fullPage: false });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("el catálogo tardío conserva el contenido realmente visible sin saltar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // This fixture releases hydration after animations, not after a wall-clock
  // delay. Keep the production timeout out of this geometry-only scenario.
  await page.route("**/config.js", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body:(await response.text()).replace(
      "initialCatalogApiTimeoutMs: 2000", "initialCatalogApiTimeoutMs: 30000"
    ) });
  });
  const delayedProducts = [
    ...Array.from({ length: 8 }, (_, index) => ({
      id: `producto-tardio-${index}`,
      category: "cakes",
      name: `Producto tardío ${index + 1}`,
      price: 20 + index,
      image: "assets/chocolate-fontana-v2.jpg",
      description: "Producto de prueba para estabilizar el catálogo.",
      ingredients: "Harina de almendra.",
      weight: "TORTA COMPLETA",
      status: "available",
      visible: true
    })),
    {
      id: "pistacho",
      category: "cakes",
      name: "Pistachio Raspberry",
      price: 54,
      image: "assets/pistachio-raspberry-fontana-v2.jpg",
      description: "Pistacho, frambuesa y harina de almendra.",
      ingredients: "Harina de almendra, pistacho y frambuesa.",
      weight: "APROX. 1 KG",
      status: "available",
      visible: true
    },
    ...[
      "ballerine", "tentacion-coco", "crumbl-blueberry", "brownie-fit", "mini-cake", "layer-cake",
      "torta-personalizada", "cachito-fit", "panzerottis", "tequenos-fit", "raviolis", "nuggets-rora",
      "agua-minalba-600", "agua-gasificada-minalba", "tevia-durazno", "san-pellegrino"
    ].map((id, index) => ({
      id,
      category: "snacks",
      name: `Producto administrado ${index + 1}`,
      price: 10 + index,
      image: "assets/chocolate-fontana-v2.jpg",
      description: "Producto administrado de prueba.",
      ingredients: "Harina de almendra.",
      weight: "DISPONIBLE",
      status: "available",
      visible: true
    }))
  ];
  const builderFlavor = (name, image, prefix) => ({
    name,
    image,
    inventoryKey:`${prefix}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    status:"available",
    stockTracked:true,
    ingredients:"Ingredientes de prueba."
  });
  const delayedBuilders = {
    fonkies: {
      visible:true,
      status:"available",
      allowPreorder:true,
      minimumQuantity:4,
      flavors:[
        ["Chips de Chocolate Oscuro", "assets/fonkie-dark-chocolate-chips-fontana-pro.jpg"],
        ["Chispa de Chocolate Blanco", "assets/fonkie-white-chocolate-chips-fontana-pro.jpg"],
        ["Pistacho con Chocolate Blanco", "assets/fonkie-pistachio-white-chocolate-fontana-pro.jpg"],
        ["Triple Chocolate Fudge", "assets/fonkie-triple-chocolate-fudge-fontana-pro.jpg"],
        ["Nutella Fit", "assets/fonkie-nutella-fit-fontana-pro.jpg"],
        ["Almond Caramel", "assets/fonkie-almond-caramel-fontana-pro.jpg"],
        ["Cinnamon Roll", "assets/fonkie-cinnamon-roll-fontana-pro.jpg"],
        ["Kinder Bueno", "assets/fonkie-kinder-bueno-fontana-pro.jpg"],
        ["Chips Ahoy Fit", "assets/fonkie-chips-ahoy-fit-fontana-pro.jpg"]
      ].map(([name, image]) => builderFlavor(name, image, "fonkie"))
    },
    fomb: {
      visible:true,
      status:"available",
      allowPreorder:true,
      sizes:[{ quantity:4, price:15 }, { quantity:12, price:30 }],
      flavors:[
        ["Pistacho", "assets/fomb-pistachio-fontana-pro.jpg"],
        ["Dubai", "assets/fomb-dubai-fontana-pro.jpg"],
        ["Ferrero", "assets/fomb-ferrero-fontana-pro.jpg"],
        ["Raffaello", "assets/fomb-raffaello-fontana-pro.jpg"]
      ].map(([name, image]) => builderFlavor(name, image, "fomb"))
    }
  };
  let releaseHydration;
  let hydrationGate = new Promise(resolve => { releaseHydration = resolve; });
  await page.route("https://api.fontanasingluten.com/v1/catalog", async route => {
    await hydrationGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ state: { products: delayedProducts, builders:delayedBuilders, operations: { verified: true, electricityEnabled: true }, settings: { stockTodayOpen: true } } })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  const preparedCatalog = page.locator("#products .product");
  await expect(preparedCatalog).toHaveCount(34);
  await expect(page.locator('#products .product[data-product-id="bottega-de-cecco-penne-rigate"] .product-safety')).toHaveCount(1);
  await expect(page.locator('#products .product[data-product-id="bottega-de-cecco-penne-rigate"] .product-dietary-seals')).toHaveCount(1);
  await expect(page.locator("#products > .catalog-group")).toHaveCount(6);
  const preparedGeometry = await page.locator("#products").evaluate(element => ({
    height: element.getBoundingClientRect().height,
    productCount: element.querySelectorAll(".product").length,
    mediaWithoutArea: [...element.querySelectorAll(".product .product-media")]
      .filter(media => media.getBoundingClientRect().width < 1 || media.getBoundingClientRect().height < 1)
      .length
  }));
  expect(preparedGeometry.productCount).toBe(34);
  expect(preparedGeometry.height).toBeGreaterThan(5000);
  expect(preparedGeometry.mediaWithoutArea).toBe(0);
  const initialCard = page.locator('#products .product[data-id="pistacho"]');
  await expect(initialCard).toBeVisible();
  await page.evaluate(() => {
    const card = document.querySelector('#products .product[data-id="pistacho"]');
    const bottega = document.querySelector('#products .product[data-product-id="bottega-de-cecco-penne-rigate"]');
    window.__catalogHydrationNodes = {
      card,
      media:card?.querySelector(".product-media"),
      image:card?.querySelector("img"),
      bottega,
      bottegaMedia:bottega?.querySelector(".product-media"),
      bottegaImage:bottega?.querySelector("img"),
      galleryNodes:[...document.querySelectorAll(".fonkie-gallery-card, .builder-gallery-card")].map(galleryCard => ({
        src:galleryCard.querySelector("img")?.getAttribute("src"),
        card:galleryCard,
        image:galleryCard.querySelector("img")
      }))
    };
  });
  await initialCard.evaluate(element => window.scrollTo({
    top: window.scrollY + element.getBoundingClientRect().top - 240,
    behavior: "instant"
  }));
  const before = await initialCard.evaluate(element => ({ top: element.getBoundingClientRect().top, scrollY }));
  releaseHydration();
  const hydratedCard = page.locator('#products [data-product-id="pistacho"]');
  await expect(hydratedCard).toBeVisible({ timeout: 4000 });
  await expect(hydratedCard).toHaveClass(/product-flip-ready/);
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(500);
  const after = await hydratedCard.evaluate(element => ({ top: element.getBoundingClientRect().top, scrollY }));
  const preservedNodes = await page.evaluate(() => {
    const stored = window.__catalogHydrationNodes;
    const card = document.querySelector('#products [data-product-id="pistacho"]');
    const bottega = document.querySelector('#products [data-product-id="bottega-de-cecco-penne-rigate"]');
    return {
      card:stored.card === card,
      media:stored.media === card?.querySelector(".product-media"),
      image:stored.image === card?.querySelector("img"),
      bottega:stored.bottega === bottega,
      bottegaMedia:stored.bottegaMedia === bottega?.querySelector(".product-media"),
      bottegaImage:stored.bottegaImage === bottega?.querySelector("img"),
      galleryNodes:stored.galleryNodes.every(storedNode => {
        const image = [...document.querySelectorAll(".fonkie-gallery-card img, .builder-gallery-card img")]
          .find(candidate => candidate.getAttribute("src") === storedNode.src);
        return storedNode.image === image && storedNode.card === image?.parentElement;
      }),
      cakeOrder:[...document.querySelectorAll('[data-catalog-group="cakes"] .product')]
        .map(product => product.dataset.productId),
      productCount:document.querySelectorAll("#products .product").length,
      groupCount:document.querySelectorAll("#products > .catalog-group").length,
      failedImages:[...document.querySelectorAll("#products img")].filter(image => image.complete && image.naturalWidth === 0).length
    };
  });
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(2);
  expect(after.scrollY).toBeGreaterThan(before.scrollY);
  expect(preservedNodes).toMatchObject({
    card:true,
    media:true,
    image:true,
    bottega:true,
    bottegaMedia:true,
    bottegaImage:true,
    galleryNodes:true,
    groupCount:5,
    failedImages:0
  });
  expect(preservedNodes.cakeOrder).toEqual([
    "producto-tardio-0", "producto-tardio-1", "producto-tardio-2", "producto-tardio-3",
    "producto-tardio-4", "producto-tardio-5", "producto-tardio-6", "producto-tardio-7",
    "pistacho"
  ]);
  expect(preservedNodes.productCount).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.style.overflowAnchor)).toBe("");

  hydrationGate = new Promise(resolve => { releaseHydration = resolve; });
  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator('#products .product[data-id="pistacho"]')).toBeVisible();
  const menuIntro = page.locator(".menu-intro");
  await menuIntro.evaluate(element => {
    const rect = element.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + rect.top - 180, behavior: "instant" });
  });
  await expect(menuIntro).toHaveClass(/menu-intro-visible/);
  await expect(menuIntro.locator(".menu-title-letter")).toHaveCount(13);
  await expect(menuIntro.locator(".menu-title-letter").last()).toHaveCSS("opacity", "1", { timeout: 2500 });
  const menuBefore = await page.evaluate(() => {
    const intro = document.querySelector(".menu-intro").getBoundingClientRect();
    const filters = document.querySelector(".filters").getBoundingClientRect();
    return { scrollY, introTop: intro.top, filtersTop: filters.top };
  });
  releaseHydration();
  await expect(page.locator('[data-product-id="producto-tardio-0"]')).toHaveClass(/product-flip-ready/, { timeout: 4000 });
  await page.evaluate(async () => {
    await document.fonts?.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  });
  const menuAfter = await page.evaluate(() => {
    const intro = document.querySelector(".menu-intro").getBoundingClientRect();
    const filters = document.querySelector(".filters").getBoundingClientRect();
    return {
      scrollY,
      introTop: intro.top,
      filtersTop: filters.top,
      overflowAnchor: document.documentElement.style.overflowAnchor,
      menuLetterCount: document.querySelectorAll(".menu-title-letter").length
    };
  });
  expect(Math.abs(menuAfter.scrollY - menuBefore.scrollY)).toBeLessThanOrEqual(1);
  expect(Math.abs(menuAfter.introTop - menuBefore.introTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(menuAfter.filtersTop - menuBefore.filtersTop)).toBeLessThanOrEqual(1);
  expect(menuAfter.overflowAnchor).toBe("");
  expect(menuAfter.menuLetterCount).toBe(13);

  hydrationGate = new Promise(resolve => { releaseHydration = resolve; });
  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator('#products .product[data-id="pistacho"]')).toBeVisible();
  const storyHeading = page.locator("#historia h2");
  await storyHeading.evaluate(element => window.scrollTo({
    top: window.scrollY + element.getBoundingClientRect().top - 180,
    behavior: "instant"
  }));
  const storyBefore = await storyHeading.evaluate(element => ({ top: element.getBoundingClientRect().top, scrollY }));
  releaseHydration();
  await expect(page.locator('[data-product-id="producto-tardio-0"]')).toHaveClass(/product-flip-ready/, { timeout: 4000 });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(500);
  const storyAfter = await storyHeading.evaluate(element => ({
    top: element.getBoundingClientRect().top,
    scrollY,
    overflowAnchor: document.documentElement.style.overflowAnchor
  }));
  expect(Math.abs(storyAfter.top - storyBefore.top)).toBeLessThanOrEqual(2);
  expect(Math.abs(storyAfter.scrollY - storyBefore.scrollY)).toBeGreaterThan(100);
  expect(storyAfter.overflowAnchor).toBe("");

  hydrationGate = new Promise(resolve => { releaseHydration = resolve; });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator("#products .product")).toHaveCount(34);
  const desktopGapCard = page.locator('#products .product[data-product-id="bottega-de-cecco-penne-rigate"]');
  await desktopGapCard.evaluate(element => window.scrollTo({
    // Put the 280 px anchor line just above the card, inside the grid gap.
    // The nearest visible row must still be preserved through hydration.
    top: window.scrollY + element.getBoundingClientRect().top - 281,
    behavior: "instant"
  }));
  const desktopBefore = await desktopGapCard.evaluate(element => ({
    top: element.getBoundingClientRect().top,
    scrollY
  }));
  expect(desktopBefore.top).toBeGreaterThan(280);
  releaseHydration();
  const desktopHydratedCard = page.locator('#products [data-product-id="bottega-de-cecco-penne-rigate"]');
  await expect(desktopHydratedCard).toHaveClass(/product-flip-ready/, { timeout: 4000 });
  await page.evaluate(async () => {
    await document.fonts?.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  });
  await page.waitForTimeout(300);
  const desktopAfter = await desktopHydratedCard.evaluate(element => ({
    top: element.getBoundingClientRect().top,
    minHeight: document.querySelector("#products").style.minHeight,
    overflowAnchor: document.documentElement.style.overflowAnchor
  }));
  expect(Math.abs(desktopAfter.top - desktopBefore.top)).toBeLessThanOrEqual(2);
  expect(desktopAfter.minHeight).toBe("");
  expect(desktopAfter.overflowAnchor).toBe("");
});

test("el catálogo tardío respeta cuando la dueña oculta todos los productos", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let releaseHydration;
  const hydrationGate = new Promise(resolve => { releaseHydration = resolve; });
  let hiddenProducts = [];
  await page.route("https://api.fontanasingluten.com/v1/catalog", async route => {
    await hydrationGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        state: {
          products:hiddenProducts,
          builders:{
            fonkies:{ visible:false, status:"sold-out", flavors:[] },
            fomb:{ visible:false, status:"sold-out", flavors:[], sizes:[] }
          },
          operations:{ verified:true, electricityEnabled:true },
          settings:{ stockTodayOpen:true }
        }
      })
    });
  });

  await page.goto("http://fontana.localhost:8767/");
  await expect(page.locator("#products .product")).toHaveCount(34);
  hiddenProducts = await page.locator("#products .product").evaluateAll(products => products.map(product => ({
    id:product.dataset.productId,
    deleted:true,
    visible:false
  })));
  releaseHydration();

  await expect(page.locator("#products .product")).toHaveCount(0);
  await expect(page.locator(".fonkie-builder")).toBeHidden();
  await expect(page.locator(".fomb-builder")).toBeHidden();
  await expect(page.locator("#products > .catalog-group:visible")).toHaveCount(0);
  await expect(page.locator("#emptyFilterState")).toBeVisible();
  await expect(page.locator("#emptyFilterTitle")).toHaveText("Menú en actualización");
  await expect(page.locator("#emptyFilterMessage")).toHaveText("Fontana publicará aquí los productos disponibles.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("las métricas del resumen abren productos con su filtro en móvil y escritorio", async ({ page }, testInfo) => {
  const consoleErrors = [];
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.locator('#stats [data-dashboard-filter="available"]').click();
  await expect(page.getByRole("heading", { name: "Productos", exact: true })).toBeVisible();
  await expect(page.locator("#statusFilter")).toHaveValue("available");
  await expect(page.locator("#productFilterSummary")).toContainText("Disponibles hoy");
  await expect(page.locator("#productFilterSummary")).toContainText(/\d+ productos?/);
  expect(await page.locator("#productList .product-row").count()).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath("resumen-disponibles-filtrado-movil.png"), fullPage: false });

  await page.getByRole("button", { name: "Ver todos", exact: true }).click();
  await expect(page.locator("#statusFilter")).toHaveValue("all");
  await expect(page.locator("#productFilterSummary")).toContainText("Todos los productos");

  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.locator('#stats [data-dashboard-filter="promo"]').click();
  await expect(page.locator("#statusFilter")).toHaveValue("promo");
  await expect(page.locator("#productFilterSummary")).toContainText("Promociones");
  await page.screenshot({ path: testInfo.outputPath("resumen-promociones-filtrado-escritorio.png"), fullPage: false });

  expect(consoleErrors).toEqual([]);
});

test("el inventario usa reservas transaccionales, vencimiento y contabilidad automática", async () => {
  const worker = readFileSync("backend/src/worker.js", "utf8");
  const migration = readFileSync("backend/migrations/0004_central_inventory.sql", "utf8");
  const wrangler = readFileSync("backend/wrangler.jsonc", "utf8");
  const checkout = readFileSync("app.js", "utf8");

  expect(migration).toContain("CREATE TRIGGER IF NOT EXISTS inventory_balance_guard");
  expect(migration).toContain("NEW.reserved > NEW.on_hand");
  expect(migration).toContain("CREATE TABLE IF NOT EXISTS stock_orders");
  expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_order_id");
  expect(worker).toContain('/v1/orders/reserve');
  expect(worker).toContain('/v1/orders/validate');
  expect(worker).toContain('resolveStockChecks');
  expect(worker).not.toContain('automaticPreorderForProduct');
  expect(worker).not.toContain('automaticPreorderForBuilder');
  expect(worker).toContain('product.allowPreorder === true');
  expect(worker).toContain('resolveReservationCart(publicState');
  expect(worker).toContain('/v1/admin/inventory');
  expect(worker).toContain('/v1/admin/orders');
  expect(worker).toContain("await expireReservations(env)");
  expect(worker).toContain("'sale'");
  expect(wrangler).toContain('"* * * * *"');
  expect(checkout).toContain('textContent = "Reservando stock…"');
  expect(checkout).toContain('/v1/orders/reserve');
  expect(checkout).toContain('/v1/orders/validate');
  expect(checkout).toContain('flavor.quantity ?? flavor.qty');
  expect(checkout).toContain('Stock reservado hasta:');
});

test("el centro de control abre y cierra Stock de hoy, repone rápido y conserva trazabilidad", async ({ page }, testInfo) => {
  const consoleErrors = [];
  page.on("pageerror", error => consoleErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();

  await expect(page.getByRole("heading", { name: "Lo que necesita una revisión" })).toBeVisible();
  await expect(page.locator("#attentionGrid .attention-card")).toHaveCount(4);
  await expect(page.locator("#todaySummary")).toContainText("Resumen de hoy");
  await expect(page.locator("#stockDayToggle")).toContainText("Pausar Stock de hoy");
  await page.locator("#stockDayToggle").click();
  await expect(page.locator("#stockDayToggle")).toContainText("Mostrar Stock de hoy");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-admin-catalog-v1")).settings.stockTodayOpen)).toBe(false);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Stock de hoy" })).toBeHidden();
  await expect(page.locator('.product[data-category="beverages"]').first()).toBeVisible();
  await expect(page.locator('.product[data-category="beverages"] .product-tag')).toHaveCount(0);
  await page.locator('.product[data-category="beverages"]').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("bebidas-sin-sticker-generico.png"), fullPage: false });

  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.getByRole("button", { name: "Inventario", exact: true }).click();
  const firstRow = page.locator("#inventoryList .inventory-row").first();
  const before = Number(await firstRow.locator("[data-stock-value]").inputValue());
  await firstRow.getByRole("button", { name: "Sumar una unidad" }).click();
  await expect(firstRow.locator("[data-stock-value]")).toHaveValue(String(before + 1));
  await firstRow.getByRole("button", { name: "Restar una unidad" }).click();
  await expect(firstRow.locator("[data-stock-value]")).toHaveValue(String(before));
  await firstRow.locator("[data-stock-value]").fill(String(before + 3));
  await firstRow.getByRole("button", { name: "Guardar" }).click();
  await expect(firstRow.locator("[data-stock-value]")).toHaveValue(String(before + 3));

  await page.getByRole("button", { name: "Abrir menú de configuración" }).click();
  await page.getByRole("button", { name: "Historial de cambios" }).click();
  await expect(page.getByRole("heading", { name: "Historial de cambios" })).toBeVisible();
  await expect(page.locator("#activityList .activity-row")).not.toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("centro-control-operativo-movil.png"), fullPage: false });

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("centro-control-operativo-escritorio.png"), fullPage: false });
  expect(consoleErrors).toEqual([]);
});

test("el panel controla la electricidad, persiste el estado y registra la dependencia por producto", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();

  const control = page.locator("#electricityControl");
  const toggle = page.locator("#electricityToggle");
  await expect(control).toBeVisible();
  await expect(page.locator("#electricityTitle")).toHaveText("Electricidad activa");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(await control.evaluate(element => element.clientHeight)).toBeLessThanOrEqual(64);
  await page.locator('summary[aria-label="Ver detalles del estado de producción"]').click();
  await expect(page.locator("#electricityDescription")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("electricidad-compacta-movil.png"), fullPage: false });

  page.once("dialog", dialog => dialog.accept());
  await toggle.click();
  await expect(page.locator("#electricityTitle")).toHaveText("Sin electricidad");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-admin-catalog-v1")).settings.productionWithElectricity)).toBe(false);

  await page.reload();
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await expect(page.locator("#electricityToggle")).toHaveAttribute("aria-checked", "false");
  await page.setViewportSize({ width: 1366, height: 900 });
  expect(await control.evaluate(element => element.clientHeight)).toBeLessThanOrEqual(72);
  await page.screenshot({ path: testInfo.outputPath("electricidad-compacta-escritorio.png"), fullPage: false });
  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await expect(page.locator('[data-builder="fonkies"] [data-builder-field="requiresElectricity"]')).toBeChecked();
  await page.getByRole("button", { name: "Fomb", exact: true }).click();
  await expect(page.locator('[data-builder="fomb"] [data-builder-field="requiresElectricity"]')).not.toBeChecked();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await page.locator('[data-product-id="ballerine"] [data-edit="ballerine"]').click();
  await expect(page.locator('#productForm [name="requiresElectricity"]')).not.toBeChecked();
});

test("sin electricidad pausa Fonkies, muestra rojo y bloquea un carrito existente sin eliminarlo", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Fonkies · Galletas" }).click();
  await openFlavorChoice(page, ".fonkie-builder");
  const firstPlus = page.locator('.fonkie-flavor[data-flavor="Chips de Chocolate Oscuro"] [data-delta="1"]');
  for (let index = 0; index < 4; index += 1) await firstPlus.click();
  await page.locator("#addFonkieBox").click();
  await expect(page.locator("#cartCount")).toHaveText("1");

  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#electricityToggle").click();

  await page.goto("/");
  await expect(page.locator("#electricityNotice")).toHaveText("Producción de Fonkies temporalmente pausada. El resto del catálogo sigue disponible.");
  await expect(page.locator(".fonkie-builder")).toContainText("Temporalmente no disponible");
  await expect(page.locator(".fonkie-builder .builder-flavor-availability").first()).toHaveText("Temporalmente no disponible");
  await expect(page.locator(".fonkie-builder")).not.toContainText("Entrega inmediata");
  await expect(page.locator(".fonkie-builder")).not.toContainText("Preguntar disponibilidad");
  const unavailableTag = page.locator(".fonkie-builder .builder-admin-tags .status-unavailable").first();
  await expect(unavailableTag).toHaveCSS("background-color", "rgb(180, 56, 56)");
  await expect(unavailableTag).toHaveCSS("color", "rgb(255, 255, 255)");
  await unavailableTag.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("fonkies-temporalmente-no-disponible-rojo.png"), fullPage: false });
  const unavailableSource = page.locator(".fonkie-gallery-card").first();
  await unavailableSource.click();
  const unavailableOverlay = page.locator(".builder-flavor-flip-card");
  await expect(unavailableOverlay).toBeVisible();
  await expect(unavailableOverlay.locator(".builder-flavor-expanded-availability")).toHaveText("Temporalmente no disponible");
  await expect(unavailableOverlay.locator(".builder-flavor-expanded-consult")).toBeHidden();
  await expect(unavailableOverlay.locator(".builder-flavor-quantity-output")).toHaveText("0");
  await expect(unavailableOverlay.getByRole("button", { name: /^Restar / })).toBeDisabled();
  await expect(unavailableOverlay.getByRole("button", { name: /^Sumar / })).toBeDisabled();
  await unavailableOverlay.locator(".builder-flavor-done").click();
  await expect(unavailableOverlay).toHaveCount(0, { timeout: 1300 });
  await expect(page.locator("#addFonkieBox")).toBeDisabled();
  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item")).toContainText("Temporalmente no disponible");
  await expect(page.locator("#continueCheckout")).toBeDisabled();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("fontana-cart-v1")).length)).toBe(1);
  await page.locator(".remove").click();
  await expect(page.locator("#cartCount")).toHaveText("0");

  await page.locator("#closeCart").click();
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await expect(page.locator(".fomb-builder")).not.toContainText("Temporalmente no disponible");
});

test("la pausa eléctrica respeta qué builder depende de electricidad", async ({ page }) => {
  const state = createBuilderAvailabilityState();
  state.settings.productionWithElectricity = false;
  state.builders.fonkies.requiresElectricity = false;
  state.builders.fomb.requiresElectricity = true;
  await page.addInitScript(({ catalog, cart }) => {
    localStorage.setItem("fontana-admin-catalog-v1", JSON.stringify(catalog));
    localStorage.setItem("fontana-cart-v1", JSON.stringify(cart));
  }, {
    catalog: state,
    cart: [{
      id: "fomb-box-4-0-4-0-0",
      productId: "fomb-box",
      name: "Caja de 4 Fomb · Un sabor",
      price: 15,
      image: "assets/fomb-pistachio-fontana-pro.jpg",
      choices: "4 Fomb con cantidad cargada · ENTREGA INMEDIATA",
      inventory: {
        kind: "fomb",
        flavors: [{ name: "Fomb con cantidad cargada", qty: 4, preorder: false, stockState: "immediate" }],
        boxSize: 4,
        extraCount: 0,
        preorder: false,
        availability: "immediate"
      },
      qty: 1
    }]
  });

  await openPreview(page);
  await expect(page.locator("#electricityNotice")).toHaveText("Producción de Fomb temporalmente pausada. El resto del catálogo sigue disponible.");
  await expect(page.locator('.fonkie-gallery-card[data-flavor="Fonkie con stock real"] .builder-flavor-availability')).toHaveText("Entrega inmediata");
  await expect(page.locator('.builder-gallery-card[data-flavor="Fomb con cantidad cargada"] .builder-flavor-availability')).toHaveText("Temporalmente no disponible");
  await page.getByRole("button", { name: "Fomb · Bombones" }).click();
  await expect(page.locator("#addFombBox")).toBeDisabled();

  await page.locator("#cartButton").click();
  await expect(page.locator(".cart-item")).toContainText("Temporalmente no disponible");
  await expect(page.locator("#continueCheckout")).toBeDisabled();
});

test("los formularios operativos conservan cabecera, contenido y acciones accesibles en móvil", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();

  async function expectUsableDialog(selector, actionName) {
    const dialog = page.locator(selector);
    await expect(dialog).toBeVisible();
    const geometry = await dialog.evaluate(element => {
      const box = element.getBoundingClientRect();
      const scroller = element.querySelector(".payment-dialog-body, .form-grid");
      const actions = element.querySelector(".dialog-actions").getBoundingClientRect();
      return {
        top: box.top,
        bottom: box.bottom,
        viewportHeight: window.innerHeight,
        actionsTop: actions.top,
        actionsBottom: actions.bottom,
        canScroll: scroller.scrollHeight > scroller.clientHeight
      };
    });
    expect(geometry.top).toBeGreaterThanOrEqual(0);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight);
    expect(geometry.actionsTop).toBeGreaterThanOrEqual(geometry.top);
    expect(geometry.actionsBottom).toBeLessThanOrEqual(geometry.viewportHeight);
    await expect(dialog.getByRole("button", { name: actionName })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cerrar" })).toBeVisible();
    return geometry;
  }

  await page.getByRole("button", { name: "+ Nuevo producto" }).first().click();
  expect((await expectUsableDialog("#productDialog", "Guardar producto")).canScroll).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("producto-modal-movil.png") });
  await page.locator("#productDialog").getByRole("button", { name: "Cerrar" }).click();

  await page.getByRole("button", { name: "Fonkies", exact: true }).click();
  await page.locator('#fonkiesEditor [data-add-flavor="fonkies"]').click();
  await expectUsableDialog("#flavorDialog", "Guardar sabor");
  await page.locator("#flavorDialog").getByRole("button", { name: "Cerrar" }).click();

  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  await page.getByRole("button", { name: "+ Registrar venta" }).click();
  expect((await expectUsableDialog("#paymentDialog", "Confirmar pago y venta")).canScroll).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("venta-modal-movil-corregido.png") });
  const paymentForm = page.locator("#paymentForm");
  const ballerine = page.locator("#saleCatalogPicker .catalog-item").filter({ hasText: "Torta Ballerine" });
  await ballerine.getByRole("button", { name: "Sumar Torta Ballerine" }).click();
  await paymentForm.locator('[name="customerName"]').fill("Revisión móvil");
  await paymentForm.locator('[name="customerPhone"]').fill("0412 765 4321");
  await paymentForm.locator('.payment-line [name="paidCurrency"]').selectOption("USD");
  await paymentForm.locator('.payment-line [name="paidAmount"]').fill("5.00");
  await paymentForm.getByRole("button", { name: "Confirmar pago y venta" }).click();
  await expect(page.locator("#salesList")).toContainText("Revisión móvil");
  await expect(page.locator("#salesList")).toContainText("Pago parcial");
  await page.locator("#saleStatusFilter").selectOption("pending");
  await expect(page.locator("#salesList")).toContainText("Revisión móvil");
  await page.locator("#salesList [data-add-sale-payment]").first().click();
  await expect(paymentForm.locator('[name="total"]')).toHaveValue("7.00");
  await paymentForm.locator('.payment-line [name="paidCurrency"]').selectOption("USD");
  await paymentForm.locator('.payment-line [name="paidAmount"]').fill("7.00");
  await paymentForm.getByRole("button", { name: "Registrar abono" }).click();
  await page.locator("#saleStatusFilter").selectOption("all");
  await expect(page.locator("#salesList")).toContainText("Confirmada");

  const saleRow = page.locator("#salesList .sale-row").filter({ hasText: "Revisión móvil" });
  await saleRow.getByRole("button", { name: "Anular venta" }).click();
  await page.locator('#voidForm [name="reason"]').fill("Registro duplicado durante la revisión");
  await page.locator('#voidForm [name="confirmImpact"]').check();
  await page.locator("#voidForm").getByRole("button", { name: "Anular y conservar historial" }).click();
  await expect(saleRow).toContainText("Anulada");
  await expect(saleRow).toContainText("Revisión móvil");
  await expect(page.locator("#salesList [data-delete-sale]")).toHaveCount(0);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("todas las áreas del panel navegan y responden sin errores", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/");
  await page.getByRole("button", { name: "Entrar al panel" }).click();

  for (const item of ["Resumen", "Productos", "Fonkies", "Fomb", "Inventario", "Pedidos", "Ventas"]) {
    await page.getByRole("button", { name: item, exact: true }).click();
    await expect(page.locator('.view.active')).toBeVisible();
  }

  for (const item of [
    ["Acceso, usuarios y Face ID", "Acceso y Face ID"],
    ["Copias y publicación", "Copias y publicación"],
    ["Historial de cambios", "Historial de cambios"]
  ]) {
    await page.getByRole("button", { name: "Abrir menú de configuración" }).click();
    await page.getByRole("button", { name: item[0] }).click();
    await expect(page.getByRole("heading", { name: item[1], exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "Abrir menú de configuración" }).click();
  await page.getByRole("button", { name: "Copias y publicación" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar copia" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^fontana-catalogo-\d{4}-\d{2}-\d{2}\.json$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
