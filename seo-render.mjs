import { categoryPages, dietaryFor, site } from "./seo-data.mjs";
export const responsiveImages = new Map();

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[character]);
}

function absoluteUrl(path = "/") {
  return new URL(path, `${site.origin}/`).href;
}

function productPath(product) {
  return `/productos/${encodeURIComponent(product.id)}/`;
}

function money(value) {
  if (value === null || value === "" || !Number.isFinite(Number(value))) return "Precio por confirmar";
  const amount = new Intl.NumberFormat(site.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value));
  return `${site.displayCurrency || "REF"}\u00a0${amount}`;
}

function productPrice(product) {
  const sizes = (product.sizes || []).filter(s=>s.price !== null && s.price !== "" && Number.isFinite(Number(s.price)));
  const available = sizes.filter(s=>s.status !== "sold-out");
  return sizes.length ? Math.min(...(available.length ? available : sizes).map(s=>Number(s.price))) : product.price;
}

function publishedAvailability(product, option = null) {
  const mode = product.availabilityMode;
  if (product.temporarilyUnavailable === true) return { state: "paused", label: "Temporalmente no disponible", schema: "OutOfStock" };
  if (mode === "sold-out") {
    return { state: "sold-out", label: "Agotado", schema: "OutOfStock" };
  }
  if (mode === "preorder" || (!mode && product.status === "sold-out" && product.allowPreorder === true)) {
    const days = Number(product.minimumBusinessDays);
    const leadTime = Number.isInteger(days) && days > 0
      ? `${days} ${days === 1 ? "día" : "días"} de preparación`
      : "plazo a confirmar";
    return { state: "preorder", label: `Preordenar · ${leadTime}`, schema: "PreOrder" };
  }
  if (product.status === "sold-out" || product.stockQuantity === 0 || option?.status === "sold-out" || option?.stockQuantity === 0) {
    return { state: "sold-out", label: "Agotado", schema: "OutOfStock" };
  }
  const quantityConfigured = product.stockQuantity !== null && product.stockQuantity !== undefined
    && product.stockQuantity !== "" && Number.isFinite(Number(product.stockQuantity));
  if (product.category === "bottega" && product.stockTracked !== true && !quantityConfigured) {
    return { state: "pending", label: "Disponibilidad por confirmar", schema: "" };
  }
  if ((product.category === "fonkies" || product.category === "fomb") && product.immediateBoxAvailable !== true) {
    return { state: "pending", label: "Sabores sujetos a disponibilidad", schema: "" };
  }
  if (product.status === "available" || mode === "available") return { state: "available", label: "Disponible", schema: "InStock" };
  return { state: "pending", label: "Disponibilidad por confirmar", schema: "" };
}

function availabilityMarkup(product) {
  const availability = publishedAvailability(product);
  return `<p class="product-availability" data-availability="${availability.state}"><span>Disponibilidad</span><strong>${escapeHtml(availability.label)}</strong></p>`;
}

function menuProductUrl(product) {
  return `/?producto=${encodeURIComponent(product.id)}#menu`;
}

function schemaScript(value) {
  return `<script type="application/ld+json">${JSON.stringify(value).replace(/</g, "\\u003c")}</script>`;
}

function dietaryTags(product) {
  const dietary = dietaryFor(product);
  return [
    dietary.glutenFree && "Sin gluten",
    dietary.sugarFree && "Sin azúcar",
    dietary.lactoseFree && "Sin lactosa",
    dietary.eggFree && "Sin huevo"
  ].filter(Boolean);
}

function commonHead({ title, description, canonical, image, schema, seoStyleFile, robots = "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1" }) {
  const socialImage = absoluteUrl(image || site.defaultSocialImage || site.defaultImage);
  return `<!doctype html>
<html lang="${site.locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="${escapeHtml(robots)}">
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <link rel="alternate" hreflang="es-VE" href="${escapeHtml(canonical)}">
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical)}">
  <meta name="apple-mobile-web-app-title" content="${escapeHtml(site.shortName)}">
  <link rel="icon" type="image/png" sizes="16x16" href="/assets/fontana-berenjena-16.png">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/fontana-berenjena-32.png">
  <link rel="icon" type="image/png" sizes="48x48" href="/assets/fontana-berenjena-48.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/fontana-berenjena-180.png">
  <link rel="manifest" href="/manifest.webmanifest">
  <meta name="theme-color" content="#6e236f">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${site.name}">
  <meta property="og:locale" content="es_VE">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(socialImage)}">
  <meta property="og:image:alt" content="${escapeHtml(title)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(socialImage)}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/${seoStyleFile}">
  <title>${escapeHtml(title)}</title>
  ${schemaScript(schema)}
</head>`;
}

function responsiveImage(image, { alt, className = "", loading = "lazy", fetchpriority = "", sizes = "(max-width: 640px) 92vw, (max-width: 1100px) 50vw, 540px" } = {}) {
  const cleanImage = String(image || site.defaultImage).replace(/^\//, "");
  const responsive = responsiveImages.get(cleanImage);
  const attributes = [
    `src="${escapeHtml(/^https?:\/\//.test(cleanImage) ? cleanImage : "/" + cleanImage)}"`,
    responsive ? `srcset="${responsive.sources.map(source => `/${escapeHtml(source.path)} ${source.width}w`).join(", ")}"` : "",
    responsive ? `sizes="${escapeHtml(sizes)}"` : "",
    `width="${responsive?.width || 900}"`,
    `height="${responsive?.height || 900}"`,
    className ? `class="${escapeHtml(className)}"` : "",
    loading ? `loading="${escapeHtml(loading)}"` : "",
    `decoding="async"`,
    fetchpriority ? `fetchpriority="${escapeHtml(fetchpriority)}"` : "",
    `alt="${escapeHtml(alt || "")}"`
  ].filter(Boolean).join(" ");
  return `<img ${attributes}>`;
}

function navigation() {
  return `<a class="skip-link" href="#contenido">Saltar al contenido</a>
  <nav class="site-nav" aria-label="Navegación principal"><div class="container nav-inner">
    <a class="brand" href="/" aria-label="Fontana, inicio">${responsiveImage("assets/fontana-seal-transparent.png", { alt: "Fontana", loading: "eager", sizes: "48px" })}<span>Fontana sin gluten</span></a>
    <div class="nav-links"><a href="/#menu">Menú</a><a href="/#historia">Nuestra esencia</a><a href="/#ubicacion">Ubicación</a></div>
    <a class="button" href="/#menu">Armar pedido</a>
  </div></nav>`;
}

function breadcrumbs(items) {
  return `<nav class="breadcrumbs container" aria-label="Migas de pan"><ol>${items.map((item, index) => `<li>${index === items.length - 1 ? escapeHtml(item.name) : `<a href="${escapeHtml(item.url)}">${escapeHtml(item.name)}</a>`}</li>`).join("")}</ol></nav>`;
}

function categoryNavigation(activeId = "") {
  return `<nav class="category-links" aria-label="Categorías del menú">${categoryPages.map(category => `<a href="/${category.slug}/"${category.id === activeId ? ' aria-current="page"' : ""}>${escapeHtml(category.navName)}</a>`).join("")}</nav>`;
}

function footer() {
  return `<footer><div class="container"><div class="footer-grid"><div><a class="brand" href="/">${responsiveImage("assets/fontana-logo-official-reverse.png", { alt: "Fontana", sizes: "48px" })}<span>Fontana sin gluten</span></a><p class="footer-copy">Cocina de autor sin gluten, sin azúcar refinada y con opciones sin lactosa. Pickup en Mañongo y delivery en Valencia norte y sur.</p></div><div><strong>Explora Fontana</strong><div class="footer-links">${categoryPages.map(category => `<a href="/${category.slug}/">${escapeHtml(category.navName)}</a>`).join("")}<a href="/informacion-del-pedido/">Información del pedido</a><a href="/privacidad/">Privacidad</a><a href="/#resenas">Reseñas reales</a></div></div></div><div class="footer-bottom">© ${new Date().getUTCFullYear()} Fontana. Pedidos sujetos a confirmación por WhatsApp.</div></div></footer>`;
}

function productCard(product) {
  const tags = dietaryTags(product);
  return `<article class="product-card">${responsiveImage(product.image, { alt: product.name, sizes: "(max-width: 520px) 94vw, (max-width: 800px) 46vw, 350px" })}<div class="product-card-body"><h2>${escapeHtml(product.name)}</h2><p>${escapeHtml(product.description)}</p><div class="product-meta">${tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>${availabilityMarkup(product)}<div class="price">${escapeHtml(money(productPrice(product)))}</div><a class="card-link" href="${productPath(product)}">Ver producto y sus ingredientes</a></div></article>`;
}

function categoryPage(category, products, seoStyleFile) {
  const canonical = `${site.origin}/${category.slug}/`;
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${canonical}#page`, url: canonical, name: category.title, description: category.description, inLanguage: site.locale, isPartOf: { "@id": `${site.origin}/#website` } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Inicio", item: `${site.origin}/` },
        { "@type": "ListItem", position: 2, name: category.navName, item: canonical }
      ] },
      { "@type": "ItemList", name: category.title, itemListElement: products.map((product, index) => ({ "@type": "ListItem", position: index + 1, url: absoluteUrl(productPath(product)), name: product.name })) }
    ]
  };
  const emptyMessage = !products.length && category.emptyMessage;
  const heroImage = products[0]?.image || (emptyMessage ? "" : site.defaultImage);
  return `${commonHead({ title: `${category.title} | Fontana`, description: category.description, canonical, image: heroImage, schema, seoStyleFile, robots: emptyMessage ? "noindex,follow" : undefined })}
<body class="category-${escapeHtml(category.id)}">${navigation()}${breadcrumbs([{ name: "Inicio", url: "/" }, { name: category.navName, url: `/${category.slug}/` }])}
<main id="contenido"><header class="hero"><div class="container hero-grid"><div><span class="eyebrow">${escapeHtml(category.eyebrow)}</span><h1>${escapeHtml(category.title)}</h1><p>${escapeHtml(emptyMessage || category.intro)}</p><div class="hero-actions"><a class="button" href="/#menu">Armar mi pedido</a><a class="button secondary" href="https://wa.me/${site.whatsapp}" rel="noopener">Consultar por WhatsApp</a></div></div>${heroImage ? `<div class="hero-media">${responsiveImage(heroImage, { alt: category.title, loading: "eager", fetchpriority: "high", sizes: "(max-width: 800px) 94vw, 470px" })}</div>` : ""}</div></header>
<section class="section"><div class="container"><div class="section-heading"><span class="eyebrow">Menú Fontana</span><h2>Conoce cada opción</h2><p>${escapeHtml(category.detail)}</p></div><div class="product-grid">${products.map(productCard).join("")}</div><p class="notice">La disponibilidad, el tiempo de preparación y el pago se confirman directamente con Fontana antes de aceptar el pedido.</p></div></section>
<section class="section alt"><div class="container"><div class="section-heading"><span class="eyebrow">Pedido informado</span><h2>Antes de confirmar</h2></div><div class="help-grid"><article class="help-card"><h3>Elige</h3><p>Revisa presentaciones, sabores, ingredientes y cantidades desde la tienda.</p></article><article class="help-card"><h3>Indica tus necesidades</h3><p>Si tienes una condición, alergia o intolerancia, descríbela en el pedido para que Fontana pueda revisar cada producto.</p></article><article class="help-card"><h3>Confirma</h3><p>El pedido, la disponibilidad y el pago quedan pendientes hasta recibir confirmación por WhatsApp.</p></article></div></div></section>
<section class="section"><div class="container"><div class="section-heading"><span class="eyebrow">También puedes explorar</span><h2>Todo el menú Fontana</h2></div>${categoryNavigation(category.id)}</div></section></main>${footer()}</body></html>`;
}

// Confirmed merchant policy; delivery is quoted by zone, never assumed free.
const merchantReturnPolicy = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: "VE",
  returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
  merchantReturnLink: `${site.origin}/informacion-del-pedido/`
};
const deliveryDescription = "Delivery en Valencia norte y sur. La tarifa depende de la zona y se confirma por WhatsApp antes de aceptar el pedido.";

function productPage(product, category, seoStyleFile) {
  const canonical = absoluteUrl(productPath(product));
  const tags = dietaryTags(product);
  const brandName = String(product.brand || "").trim() || (product.category === "bottega" ? "" : site.shortName);
  const availability = publishedAvailability(product);
  const offerAvailability = availability.schema ? `https://schema.org/${availability.schema}` : "";
  let offers = product.price !== null && product.price !== "" && Number.isFinite(Number(product.price)) ? {
    "@type": "Offer", url: canonical, priceCurrency: site.currency, price: Number(product.price),
    ...(offerAvailability ? { availability: offerAvailability } : {}),
    hasMerchantReturnPolicy: { ...merchantReturnPolicy },
    itemCondition: "https://schema.org/NewCondition", seller: { "@id": `${site.origin}/#business` }
  } : undefined;
  if (product.sizes?.length) {
    offers = product.sizes.filter(s=>s.price !== null && s.price !== "" && Number.isFinite(Number(s.price))).map(size=>{
      const sizeAvailability = publishedAvailability(product, size);
      return { "@type":"Offer",name:size.name,url:canonical,priceCurrency:site.currency,price:Number(size.price),
        hasMerchantReturnPolicy: { ...merchantReturnPolicy },
        ...(sizeAvailability.schema ? {availability:`https://schema.org/${sizeAvailability.schema}`} : {}) };
    });
    if (!offers.length) offers=undefined;
  }
  const schemaProduct = {
    "@type": "Product", "@id": `${canonical}#product`, name: product.name, image: [absoluteUrl(product.image)],
    description: product.description, sku: product.id, category: category.title, url: canonical,
    ...(brandName ? { brand: { "@type": "Brand", name: brandName } } : {}),
    ...(offers ? { offers } : {}),
    ...(tags.length ? { additionalProperty: tags.map(tag => ({ "@type": "PropertyValue", name: tag, value: true })) } : {})
  };
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      schemaProduct,
      { "@type": "WebPage", "@id": `${canonical}#page`, url: canonical, name: `${product.name} | Fontana`, description: product.description, inLanguage: site.locale, mainEntity: { "@id": `${canonical}#product` }, isPartOf: { "@id": `${site.origin}/#website` } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Inicio", item: `${site.origin}/` },
        { "@type": "ListItem", position: 2, name: category.navName, item: `${site.origin}/${category.slug}/` },
        { "@type": "ListItem", position: 3, name: product.name, item: canonical }
      ] }
    ]
  };
  const metaDescription = `${product.name}. ${product.description?.trim() || "Consulta disponibilidad y pedidos en Fontana."} Pickup en Mañongo o delivery en Valencia norte y sur.`.replace(/\s+/g, " ");
  return `${commonHead({ title: `${product.name} | Fontana`, description: metaDescription, canonical, image: product.image, schema, seoStyleFile })}
<body class="category-${escapeHtml(category.id)}">${navigation()}${breadcrumbs([{ name: "Inicio", url: "/" }, { name: category.navName, url: `/${category.slug}/` }, { name: product.name, url: productPath(product) }])}
<main id="contenido"><section class="section"><div class="container detail-grid"><div class="detail-photo">${responsiveImage(product.image, { alt: product.name, loading: "eager", fetchpriority: "high", sizes: "(max-width: 800px) 94vw, 510px" })}</div><div class="detail-copy"><span class="eyebrow">${escapeHtml(category.navName)} Fontana</span><h1>${escapeHtml(product.name)}</h1><p class="lede">${escapeHtml(product.description)}</p><div class="product-meta">${tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>${availabilityMarkup(product)}${product.sizes?.length ? `<ul class="notice">${product.sizes.map(size=>`<li>${escapeHtml(size.name)} · ${escapeHtml(money(size.price))} · ${escapeHtml(publishedAvailability(product, size).label)}</li>`).join("")}</ul>` : ""}<div class="detail-facts"><div class="fact"><small>Precio publicado</small><strong>${escapeHtml(money(productPrice(product)))}</strong></div><div class="fact"><small>Presentación</small><strong>${escapeHtml(product.weight || "Presentación por confirmar")}</strong></div></div><div class="ingredients"><h2>Ingredientes publicados</h2><p>${escapeHtml(product.ingredients || "Los ingredientes se confirman directamente con Fontana según la personalización elegida.")}</p></div><p class="notice">Si tienes una condición, alergia o intolerancia, indícala al armar el pedido. Fontana revisará los ingredientes y las instrucciones antes de aceptarlo.</p><div class="hero-actions"><a class="button" href="${escapeHtml(menuProductUrl(product))}">${availability.state === "sold-out" || availability.state === "paused" ? "Ver disponibilidad en la tienda" : "Armar pedido en la tienda"}</a><a class="button secondary" href="/${category.slug}/">Ver más ${escapeHtml(category.navName.toLowerCase())}</a></div></div></div></section>
<section class="section alt"><div class="container"><div class="section-heading"><p class="notice">No se aceptan devoluciones. <a href="/informacion-del-pedido/">Ver condiciones del pedido</a>.</p><span class="eyebrow">Entrega y confirmación</span><h2>Cómo pedir</h2></div><div class="help-grid"><article class="help-card"><h3>Pickup</h3><p>Retiro en Mañongo; los detalles se coordinan por WhatsApp.</p></article><article class="help-card"><h3>Delivery</h3><p>${escapeHtml(deliveryDescription)}</p></article><article class="help-card"><h3>Pago</h3><p>El pedido queda pendiente hasta que Fontana confirme disponibilidad y pago.</p></article></div></div></section>
<section class="section"><div class="container"><div class="section-heading"><span class="eyebrow">Explora Fontana</span><h2>Otras categorías</h2></div>${categoryNavigation(category.id)}</div></section></main>${footer()}</body></html>`;
}

function informationPage(seoStyleFile) {
  const canonical = `${site.origin}/informacion-del-pedido/`;
  const schema = { "@context": "https://schema.org", "@type": "WebPage", url: canonical, name: "Información del pedido | Fontana", inLanguage: site.locale };
  return `${commonHead({ title: "Información del pedido | Fontana", description: "Cómo se confirman los pedidos, pagos, entregas, cambios y necesidades alimentarias en Fontana.", canonical, schema, seoStyleFile })}
<body>${navigation()}${breadcrumbs([{ name: "Inicio", url: "/" }, { name: "Información del pedido", url: "/informacion-del-pedido/" }])}
<main id="contenido"><header class="hero compact-hero"><div class="container"><span class="eyebrow">Antes de pedir</span><h1>Información del pedido</h1><p>Queremos que sepas qué ocurre desde que armas tu carrito hasta que Fontana confirma la preparación.</p></div></header>
<section class="section"><div class="container policy-stack"><article><h2>Confirmación y pago</h2><p>El total que muestra la tienda es estimado hasta que Fontana confirme por WhatsApp la disponibilidad, la modalidad de entrega y el pago. En pedidos con inventario controlado, la tienda puede reservar las unidades durante 30 minutos mientras se completa la confirmación.</p></article><article><h2>Pickup y delivery</h2><p>El pickup se coordina en Mañongo y los detalles exactos se comparten por WhatsApp. ${escapeHtml(deliveryDescription)}</p></article><article><h2>Plazos de preparación y entrega</h2><p>Los productos disponibles hoy se coordinan para el mismo día según stock. Las preórdenes requieren 2 días de anticipación, tal como indica la tienda. La fecha y el horario de pickup o delivery se confirman por WhatsApp antes de aceptar el pedido.</p></article><article><h2>Devoluciones</h2><p>No se aceptan devoluciones. Para consultar una incidencia con tu pedido, comunícate con Fontana por WhatsApp.</p></article><article><h2>Cambios o cancelaciones</h2><p>Solicita cualquier cambio o cancelación por WhatsApp. Fontana revisará cada solicitud según el estado del pedido, el pago y si la preparación ya comenzó. Antes de realizar un pago adicional, espera siempre la confirmación directa de Fontana.</p></article><article><h2>Alergias, intolerancias y condiciones</h2><p>Las fichas muestran los ingredientes publicados, pero algunas recetas incluyen huevo, leche, frutos secos u otros alérgenos. Si tienes enfermedad celíaca, una alergia, intolerancia o condición médica, indícala en el checkout. La etiqueta de la web no sustituye la revisión individual y el pedido permanece pendiente hasta que Fontana confirme si puede atenderlo de forma segura.</p></article><article><h2>Conservación e instrucciones</h2><p>Las instrucciones pueden cambiar según el producto y la modalidad de entrega. Solicítalas al confirmar el pedido y sigue la indicación específica que Fontana envíe por WhatsApp.</p></article><div class="notice">¿Tienes una duda antes de comprar? Escríbenos por WhatsApp y menciona el producto que deseas consultar.</div><a class="button" href="https://wa.me/${site.whatsapp}?text=${encodeURIComponent("Hola Fontana, quisiera aclarar una duda antes de hacer mi pedido.")}" rel="noopener">Consultar por WhatsApp</a></div></section></main>${footer()}</body></html>`;
}

function privacyPage(seoStyleFile) {
  const canonical = `${site.origin}/privacidad/`;
  const schema = { "@context": "https://schema.org", "@type": "WebPage", url: canonical, name: "Privacidad | Fontana", inLanguage: site.locale };
  return `${commonHead({ title: "Privacidad | Fontana", description: "Información sobre los datos utilizados para preparar, reservar y confirmar pedidos de Fontana.", canonical, schema, seoStyleFile })}
<body>${navigation()}${breadcrumbs([{ name: "Inicio", url: "/" }, { name: "Privacidad", url: "/privacidad/" }])}
<main id="contenido"><header class="hero compact-hero"><div class="container"><span class="eyebrow">Tus datos</span><h1>Privacidad</h1><p>Usamos únicamente la información necesaria para revisar, reservar y coordinar tu pedido.</p></div></header>
<section class="section"><div class="container policy-stack"><article><h2>Qué información se solicita</h2><p>El checkout puede solicitar nombre, teléfono, modalidad de entrega, dirección, fecha, forma de pago, observaciones y la información alimentaria que decidas comunicar. Cuando Fontana confirma un cobro, su registro administrativo también conserva los productos adquiridos, el monto, moneda, método, referencia de la operación y la tasa histórica utilizada cuando el pago fue en bolívares. No se solicitan ni guardan contraseñas bancarias ni números completos de tarjetas.</p></article><article><h2>Para qué se utiliza</h2><p>Los datos se usan para validar el carrito, crear una reserva operativa cuando corresponde, coordinar el pedido por WhatsApp, conciliar pagos, conservar saldos y mantener el historial necesario para gestionar pedidos, ventas y clientes recurrentes. Fontana no usa este historial para publicidad comportamental.</p></article><article><h2>Dónde se procesa</h2><p>La reserva y el registro administrativo se procesan mediante la infraestructura privada de Fontana en Cloudflare y el resumen se abre en WhatsApp para que puedas enviarlo. Las tasas del Banco Central de Venezuela se guardan únicamente como referencia histórica de los movimientos en bolívares. Fontana no publica los datos del cliente, los pagos ni las cantidades de inventario en la tienda.</p></article><article><h2>Quién puede acceder</h2><p>El acceso administrativo está restringido a cuentas autorizadas de Fontana y cada cambio conserva trazabilidad. No incluyas contraseñas, datos bancarios completos ni información médica que no sea necesaria para revisar el pedido.</p></article><article><h2>Consultas sobre tus datos</h2><p>Puedes escribir a Fontana por WhatsApp para solicitar acceso, corrección o revisión de la eliminación de tus datos. Algunos datos de ventas, pagos, anulaciones y movimientos pueden necesitar conservarse para mantener la integridad del historial operativo y cumplir obligaciones aplicables.</p></article><a class="button" href="https://wa.me/${site.whatsapp}?text=${encodeURIComponent("Hola Fontana, tengo una consulta sobre los datos de mi pedido.")}" rel="noopener">Consultar por WhatsApp</a></div></section></main>${footer()}</body></html>`;
}

function notFoundPage(seoStyleFile) {
  const canonical = `${site.origin}/404.html`;
  const schema = { "@context": "https://schema.org", "@type": "WebPage", name: "Página no encontrada | Fontana", inLanguage: site.locale };
  return `${commonHead({ title: "Página no encontrada | Fontana", description: "La página que buscas no está disponible. Regresa al menú de Fontana.", canonical, schema, seoStyleFile, robots: "noindex,follow" })}
<body>${navigation()}<main id="contenido"><section class="not-found"><div class="container"><span class="eyebrow">Error 404</span><h1>Este antojo cambió de lugar</h1><p>La página que buscas no está disponible, pero todo el menú Fontana sigue aquí.</p><div class="hero-actions"><a class="button" href="/#menu">Volver al menú</a><a class="button secondary" href="/">Ir al inicio</a></div>${categoryNavigation()}</div></section></main>${footer()}</body></html>`;
}


export { escapeHtml, absoluteUrl, productPath, categoryPage, productPage, informationPage, privacyPage, notFoundPage };
