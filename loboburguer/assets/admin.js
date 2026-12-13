/* Loboburguer — panel: PIN, precios, fotos, platos nuevos y eliminados. */
(function () {
  var menu = window.LOBO_MENU;
  var config = window.LOBO_CONFIG || {};
  var app = document.getElementById("app");
  var bar = document.getElementById("bar");
  var barText = document.getElementById("barText");
  var retryBtn = document.getElementById("retry");
  var undoBtn = document.getElementById("undo");

  var base = String(config.supabaseUrl || "").replace(/\/$/, "");
  var apiKey = config.supabaseKey || "";
  var stateId = config.stateId || "__lobo_menu__";
  /* Con stateKey el panel administra una carta extra guardada dentro de la
     misma fila, por ejemplo la carta de noche en __noche__. */
  var stateKey = String(config.stateKey || "");
  var bucket = config.bucket || "menu";
  var PIN = String(config.pin || "1987");
  var UNLOCKED = "lobo_admin_unlocked";

  /* Nombre de la carta que se está editando: "carta de las mesas",
     "carta de desayunos" o "carta de noche". */
  var cardLabel = stateKey === "__noche__" ? "carta de noche"
    : stateKey === "__desayunos__" ? "carta de desayunos"
    : "carta de las mesas";
  var badgeText = config.badge || "Plato nocturno";
  var qrUrl = config.qrUrl || "https://loboburger.site/qr.html";

  var defaults = {};
  var current = {};
  var root = {};
  var saved = {};
  var meta = { removed: [], added: [] };
  var dirty = false;
  var saving = false;
  var queued = false;
  var saveTimer = null;
  var retryTimer = null;
  var hideTimer = null;
  var started = false;
  var undoState = null;

  /* Valores por defecto de la carta de domicilios: solo se usan si esa carta
     todavía no tiene datos propios guardados. */
  var DOMI_DEFAULTS = {
    whatsapp: "584149552961",
    phoneLabel: "0414-9552961",
    minimum: 8,
    timing: "35 a 50 minutos",
    greeting: "Hola, quiero hacer un pedido a domicilio 🛵",
    feeNote: "El envío se calcula según la distancia y la hora; te lo confirmamos por WhatsApp.",
    hours: { open: "06:30", close: "00:00" },
    lateFrom: "17:00",
    pay: {
      methods: ["Pago móvil", "Efectivo"],
      notes: {
        "Pago móvil": "Envíenme banco, cédula y teléfono para hacer la transferencia.",
        "Efectivo": "Pago en efectivo al recibir el pedido."
      }
    }
  };

  /* Dirección del QR único: la página qr.html lee este enlace y manda al
     cliente a la carta que corresponda. Si está vacío, qr.html muestra el
     menú para elegir la carta. */
  var qr = { link: "" };

  var domi = null;

  if (!menu) return;

  /* ---------- utilidades ---------- */

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toNumber(raw) {
    var value = String(raw == null ? "" : raw).trim().replace(",", ".");
    if (value === "") return null;
    var number = Number(value);
    return isFinite(number) && number >= 0 ? number : null;
  }

  function priceText(value) {
    return value === null || value === undefined ? "" : String(value).replace(".", ",");
  }

  function slugify(text) {
    return String(text == null ? "" : text)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "plato";
  }

  function photoSrc(value) {
    if (!value) return "";
    if (/^(https?:|data:|blob:|\/)/.test(value)) return value;
    if (value.indexOf("assets/") === 0) return value;
    return "assets/img/d/" + value + ".jpg";
  }

  function rowNodes() {
    return Array.prototype.slice.call(app.querySelectorAll(".row"));
  }

  function normalizeMeta(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    return {
      removed: Array.isArray(source.removed) ? source.removed.slice() : [],
      added: Array.isArray(source.added) ? source.added.slice() : []
    };
  }

  function countText(total) {
    return total + (total === 1 ? " plato" : " platos");
  }

  /* ---------- datos de la carta de domicilios ---------- */

  function numberOr(value, fallback) {
    var number = toNumber(value);
    return number === null ? fallback : number;
  }

  function timeOr(value, fallback) {
    var match = String(value == null ? "" : value).trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return fallback;
    var h = Math.min(23, Number(match[1]));
    var m = Math.min(59, Number(match[2]));
    return (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m);
  }

  function normalizeDomi(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var notes = source.pay && typeof source.pay.notes === "object" ? source.pay.notes : {};
    var methods = Array.isArray(source.pay && source.pay.methods) && source.pay.methods.length
      ? source.pay.methods.slice()
      : DOMI_DEFAULTS.pay.methods.slice();
    var hours = source.hours && typeof source.hours === "object" ? source.hours : {};

    var out = {
      whatsapp: String(source.whatsapp || DOMI_DEFAULTS.whatsapp).replace(/\D/g, "") || DOMI_DEFAULTS.whatsapp,
      phoneLabel: String(source.phoneLabel || DOMI_DEFAULTS.phoneLabel),
      minimum: numberOr(source.minimum, DOMI_DEFAULTS.minimum),
      timing: String(source.timing || DOMI_DEFAULTS.timing),
      greeting: String(source.greeting || DOMI_DEFAULTS.greeting),
      feeNote: String(source.feeNote || DOMI_DEFAULTS.feeNote),
      hours: {
        open: timeOr(hours.open, DOMI_DEFAULTS.hours.open),
        close: timeOr(hours.close, DOMI_DEFAULTS.hours.close)
      },
      lateFrom: timeOr(source.lateFrom, DOMI_DEFAULTS.lateFrom),
      pay: { methods: methods, notes: {} }
    };

    methods.forEach(function (method) {
      out.pay.notes[method] = String(notes[method] || DOMI_DEFAULTS.pay.notes[method] || "");
    });

    return out;
  }

  function buildDomiPanel(open) {
    var panel = document.createElement("details");
    panel.className = "panel";
    panel.setAttribute("data-section", "domicilios");
    panel.open = open !== undefined ? open : true;

    var head = document.createElement("summary");
    head.className = "panel__head";
    head.innerHTML =
      '<svg class="panel__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<span class="panel__title">Carta de domicilios</span>' +
      '<span class="panel__count" data-domi-wa></span>';
    head.querySelector("[data-domi-wa]").textContent = "wa.me/" + domi.whatsapp;
    panel.appendChild(head);

    function field(name, label, value, mode, hint) {
      return "<label>" + esc(label) +
        '<input data-domi="' + name + '" type="text"' + (mode ? ' inputmode="' + mode + '"' : "") +
        ' autocomplete="off" value="' + esc(value) + '">' +
        (hint ? "<span>" + esc(hint) + "</span>" : "") +
      "</label>";
    }

    function area(name, label, value) {
      return "<label>" + esc(label) +
        '<textarea data-domi="' + name + '" rows="2">' + esc(value) + "</textarea>" +
      "</label>";
    }

    function timeField(name, label, value, hint) {
      return "<label>" + esc(label) +
        '<input data-domi="' + name + '" type="time" value="' + esc(value) + '">' +
        (hint ? "<span>" + esc(hint) + "</span>" : "") +
      "</label>";
    }

    var body = document.createElement("div");
    body.className = "panel__body";

    var form = document.createElement("form");
    form.className = "domi";
    form.innerHTML =
      '<p class="domi__note">Solo cambia la carta de domicilios. Los platos, precios y fotos son los mismos del panel de abajo.</p>' +
      '<div class="domi__grid">' +
        field("whatsapp", "WhatsApp con código de país", domi.whatsapp, "numeric", "Ej. 584149552961") +
        field("phoneLabel", "Teléfono visible", domi.phoneLabel) +
        field("minimum", "Pedido mínimo $", priceText(domi.minimum), "decimal") +
        field("timing", "Tiempo de entrega", domi.timing) +
        timeField("hours:open", "Abre a las", domi.hours.open) +
        timeField("hours:close", "Cierra a las", domi.hours.close, "12:00 de la noche = 00:00") +
        timeField("lateFrom", "Carta de la noche desde", domi.lateFrom, "Hamburguesas y especiales de la noche") +
      "</div>" +
      field("greeting", "Saludo del botón de WhatsApp", domi.greeting) +
      area("feeNote", "Texto del envío (sin costo fijo)", domi.feeNote) +
      '<div class="domi__grid domi__grid--pay">' +
        area("pay:Pago móvil", "Mensaje para Pago móvil", domi.pay.notes["Pago móvil"] || "") +
        area("pay:Efectivo", "Mensaje para Efectivo", domi.pay.notes["Efectivo"] || "") +
      "</div>" +
      '<p class="domi__hint">El envío no tiene precio fijo: el cliente lo ve como “según distancia y hora” y se confirma en el WhatsApp. Elige Pago móvil o Efectivo solo para avisar cómo paga; la carta no cobra nada.</p>';

    form.addEventListener("input", function (event) {
      var node = event.target;
      var key = node.getAttribute("data-domi");
      if (!key) return;

      if (key.indexOf("pay:") === 0) domi.pay.notes[key.slice(4)] = node.value;
      else if (key === "whatsapp") domi.whatsapp = node.value.replace(/\D/g, "");
      else if (key === "hours:open" || key === "hours:close") {
        var part = key.slice(6);
        domi.hours[part] = /^\d{1,2}:\d{2}$/.test(node.value) ? timeOr(node.value, domi.hours[part]) : domi.hours[part];
      } else if (key === "lateFrom") domi.lateFrom = timeOr(node.value, domi.lateFrom);
      else if (key === "minimum") domi[key] = numberOr(node.value, 0);
      else domi[key] = node.value;

      var badge = head.querySelector("[data-domi-wa]");
      if (badge) badge.textContent = "wa.me/" + domi.whatsapp;
      onEdit();
    });

    form.addEventListener("submit", function (event) { event.preventDefault(); });

    body.appendChild(form);
    panel.appendChild(body);
    return panel;
  }

  /* ---------- datos del QR ---------- */

  function normalizeLink(value) {
    var text = String(value == null ? "" : value).trim();
    if (!text) return "";
    if (/^https?:\/\//i.test(text)) return text;
    return text.replace(/^\.?\//, "");
  }

  function normalizeQr(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    return { link: normalizeLink(source.link) };
  }

  function qrTag(url) {
    if (typeof window.qrcode !== "function") return null;
    var code = window.qrcode(0, "M");
    code.addData(url);
    code.make();
    var box = document.createElement("div");
    box.className = "qr__code";
    box.innerHTML = code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    return { box: box, code: code };
  }

  function buildQrPanel(open) {
    var panel = document.createElement("details");
    panel.className = "panel";
    panel.setAttribute("data-section", "qr");
    panel.open = open !== undefined ? open : false;

    var head = document.createElement("summary");
    head.className = "panel__head";
    head.innerHTML =
      '<svg class="panel__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<span class="panel__title">QR de las mesas</span>' +
      '<span class="panel__count" data-qr-badge></span>';
    panel.appendChild(head);

    var body = document.createElement("div");
    body.className = "panel__body";

    var form = document.createElement("form");
    form.className = "domi qr";
    form.innerHTML =
      '<p class="domi__note">Este QR es uno solo para todas las cartas. Siempre apunta a <strong>' + esc(qrUrl) + '</strong>; desde aquí eliges a qué carta manda. Si dejas el enlace vacío, el cliente ve un menú para escoger la carta.</p>' +
      '<div class="qr__top">' +
        '<div class="qr__frame" data-qr-frame></div>' +
        '<div class="qr__actions">' +
          '<p class="qr__url">' + esc(qrUrl) + '</p>' +
          '<a class="qr__btn" data-qr-open href="' + esc(qrUrl) + '" target="_blank" rel="noopener">Abrir el QR</a>' +
          '<button class="qr__btn" type="button" data-qr-save>Descargar el QR</button>' +
        '</div>' +
      '</div>' +
      '<label>Enlace al que manda el QR' +
        '<input data-qr="link" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="index.html" value="' + esc(qr.link) + '">' +
        '<span>Vacío = el cliente elige la carta en el QR. Escribe una dirección de la carta, por ejemplo index.html, noche.html, desayunos.html o domicilios.html.</span>' +
      '</label>' +
      '<p class="qr__label">Escoge la carta que abre el QR</p>' +
      '<div class="qr__quick">' +
        '<button type="button" data-qr-set="">Elegir carta en el QR</button>' +
        '<button type="button" data-qr-set="index.html">Almuerzo (mesas)</button>' +
        '<button type="button" data-qr-set="desayunos.html">Desayunos</button>' +
        '<button type="button" data-qr-set="noche.html">Noche</button>' +
        '<button type="button" data-qr-set="domicilios.html">Domicilios</button>' +
      '</div>' +
      '<p class="domi__hint">Para una mesa concreta sin tocar esto, imprime su QR con <strong>' + esc(qrUrl) + '?m=mesas</strong> (o <code>?m=desayunos</code>, <code>?m=noche</code>, <code>?m=domicilios</code>): ese QR va directo a esa carta aunque aquí haya otro enlace.</p>';

    var frame = form.querySelector("[data-qr-frame]");
    var tag = qrTag(qrUrl);
    if (tag) frame.appendChild(tag.box);
    else frame.textContent = "No se pudo dibujar el QR.";

    var quick = Array.prototype.slice.call(form.querySelectorAll("[data-qr-set]"));

    function syncBadge() {
      var badge = head.querySelector("[data-qr-badge]");
      if (badge) badge.textContent = qr.link ? qr.link.replace(/^https?:\/\//, "") : "Elige la carta en el QR";
      quick.forEach(function (button) {
        var on = normalizeLink(button.getAttribute("data-qr-set")) === qr.link;
        if (on) button.setAttribute("data-on", "");
        else button.removeAttribute("data-on");
      });
    }
    syncBadge();

    var input = form.querySelector('[data-qr="link"]');

    input.addEventListener("input", function () {
      qr.link = normalizeLink(input.value);
      syncBadge();
      onEdit();
    });

    input.addEventListener("blur", function () {
      input.value = qr.link;
      syncBadge();
      onEdit();
    });

    quick.forEach(function (button) {
      button.addEventListener("click", function () {
        qr.link = normalizeLink(button.getAttribute("data-qr-set"));
        input.value = qr.link;
        syncBadge();
        onEdit();
        /* El botón guarda al momento, sin esperar la pausa del guardado. */
        clearTimeout(saveTimer);
        save();
        showBar(qr.link ? "Listo: el QR ahora abre " + button.textContent + "." : "Listo: el QR deja que el cliente elija la carta.", "ok");
      });
    });

    form.querySelector("[data-qr-save]").addEventListener("click", function () {
      var code = qrTag(qrUrl);
      if (!code) return;
      var link = document.createElement("a");
      link.href = code.code.createDataURL(8, 2);
      link.download = "qr-loboburguer.png";
      link.click();
    });

    form.addEventListener("submit", function (event) { event.preventDefault(); });

    body.appendChild(form);
    panel.appendChild(body);
    return panel;
  }

  /* ---------- pedidos a domicilio ---------- */

  function rpc(name, body) {
    return fetch(base + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: {
        apikey: apiKey,
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body || {})
    }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  }

  function dayStart(daysAgo) {
    var date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (daysAgo || 0));
    return date.getTime();
  }

  function whenText(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    var day = date.getDate();
    var month = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][date.getMonth()];
    var h = date.getHours();
    var m = date.getMinutes();
    return day + " " + month + " · " + h + ":" + (m < 10 ? "0" + m : m);
  }

  function buildPedsPanel(open) {
    var panel = document.createElement("details");
    panel.className = "panel";
    panel.setAttribute("data-section", "pedidos");
    panel.open = open !== undefined ? open : false;

    var head = document.createElement("summary");
    head.className = "panel__head";
    head.innerHTML =
      '<svg class="panel__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<span class="panel__title">Pedidos a domicilio</span>' +
      '<span class="panel__count" data-peds-badge>Cargando…</span>';
    panel.appendChild(head);

    var body = document.createElement("div");
    body.className = "panel__body";

    var wrap = document.createElement("div");
    wrap.className = "peds";
    wrap.innerHTML =
      '<p class="peds__note">Aquí quedan los clientes que enviaron su pedido por la carta de domicilios. Se guardan solos en la base y se borran solos a los 10 días. Toca el teléfono para escribirle por WhatsApp.</p>' +
      '<div class="peds__stats" data-peds-stats></div>' +
      '<div class="peds__bar">' +
        '<button type="button" class="qr__btn" data-peds-reload>Actualizar</button>' +
        '<button type="button" class="qr__btn" data-peds-clean>Borrar los de más de 10 días</button>' +
      '</div>' +
      '<div class="peds__list" data-peds-list><p class="peds__empty">Abriendo la lista…</p></div>';
    body.appendChild(wrap);
    panel.appendChild(body);

    var badge = head.querySelector("[data-peds-badge]");
    var stats = wrap.querySelector("[data-peds-stats]");
    var list = wrap.querySelector("[data-peds-list]");
    var loaded = false;
    var rows = [];

    function paint() {
      var today = dayStart(0);
      var week = dayStart(6);
      var clients = {};
      var sold = 0;
      var todayCount = 0;
      var weekCount = 0;

      rows.forEach(function (row) {
        var at = new Date(row.creado_en).getTime();
        var who = String(row.telefono || "").replace(/\D/g, "") || row.cliente || "";
        if (who) clients[who] = true;
        if (at >= today) todayCount += 1;
        if (at >= week) weekCount += 1;
        if (row.total !== null && row.total !== undefined) sold += Number(row.total) || 0;
      });

      var count = Object.keys(clients).length;
      badge.textContent = rows.length + (rows.length === 1 ? " pedido" : " pedidos");

      stats.innerHTML =
        '<div class="peds__stat"><b>' + rows.length + "</b><span>Pedidos (10 días)</span></div>" +
        '<div class="peds__stat"><b>' + count + "</b><span>Clientes distintos</span></div>" +
        '<div class="peds__stat"><b>' + todayCount + "</b><span>Hoy</span></div>" +
        '<div class="peds__stat"><b>' + weekCount + "</b><span>Últimos 7 días</span></div>" +
        '<div class="peds__stat"><b>$' + priceText(Math.round(sold * 100) / 100) + "</b><span>Total en platos</span></div>";

      if (!rows.length) {
        list.innerHTML = '<p class="peds__empty">Todavía no hay pedidos guardados. Cuando un cliente envíe su pedido por la carta de domicilios, aparece aquí.</p>';
        return;
      }

      list.innerHTML = rows.map(function (row) {
        var phone = String(row.telefono || "").replace(/\D/g, "");
        var wa = phone.length >= 7 ? '<a class="pord__phone" href="https://wa.me/' + (phone.length <= 11 ? "58" + phone.replace(/^0/, "") : phone) + '" target="_blank" rel="noopener">' + esc(row.telefono) + "</a>" : '<span class="pord__phone">' + esc(row.telefono || "sin teléfono") + "</span>";
        var platos = Array.isArray(row.platos) ? row.platos : [];
        var lines = platos.map(function (line) {
          var extra = line.sin ? " sin " + line.sin : "";
          var note = line.nota ? " · nota: " + line.nota : "";
          return (line.cantidad || 1) + " × " + (line.plato || "") + extra + note;
        }).join(" | ");
        var money = row.total === null || row.total === undefined ? "a confirmar" : "$" + priceText(row.total);

        return '<article class="pord">' +
          '<div class="pord__top">' +
            '<b class="pord__name">' + esc(row.cliente || "Cliente") + "</b>" +
            '<span class="pord__when">' + esc(whenText(row.creado_en)) + "</span>" +
          "</div>" +
          '<p class="pord__meta">' + wa +
            (row.pago ? " · " + esc(row.pago) : "") +
            " · " + (row.platos_count || platos.length) + " platos · <b>" + esc(money) + "</b></p>" +
          (row.direccion ? '<p class="pord__dir">' + esc(row.direccion) + (row.referencia ? " · " + esc(row.referencia) : "") + "</p>" : "") +
          (lines ? '<p class="pord__items">' + esc(lines) + "</p>" : "") +
        "</article>";
      }).join("");
    }

    function load() {
      badge.textContent = "Cargando…";
      return rpc("panel_pedidos", { p_pin: PIN })
        .then(function (data) {
          rows = Array.isArray(data) ? data : [];
          loaded = true;
          paint();
        })
        .catch(function () {
          badge.textContent = "Sin conexión";
          list.innerHTML = '<p class="peds__empty">No se pudo cargar la lista. Revisa la conexión y toca Actualizar.</p>';
        });
    }

    wrap.querySelector("[data-peds-reload]").addEventListener("click", function () {
      loadPeds();
    });

    wrap.querySelector("[data-peds-clean]").addEventListener("click", function () {
      rpc("panel_pedidos_limpiar", { p_pin: PIN })
        .then(function (deleted) {
          showBar(deleted ? "Se borraron " + deleted + " pedidos viejos." : "No había pedidos de más de 10 días.", "ok");
          loadPeds();
        })
        .catch(function () {
          showBar("No se pudo borrar. Revisa la conexión.", "error");
        });
    });

    panel.addEventListener("toggle", function () {
      if (panel.open && !loaded) loadPeds();
    });

    function loadPeds() { return load(); }

    loadPeds();

    return panel;
  }

  function showBar(text, state, autoHide) {
    clearTimeout(hideTimer);
    bar.hidden = false;
    bar.setAttribute("data-state", state);
    barText.textContent = text;
    retryBtn.hidden = state !== "error";
    undoBtn.hidden = !undoState;
    if (autoHide) {
      hideTimer = setTimeout(function () {
        bar.hidden = true;
        undoBtn.hidden = true;
        undoState = null;
      }, typeof autoHide === "number" ? autoHide : 2600);
    }
  }

  function hideBar() {
    clearTimeout(hideTimer);
    bar.hidden = true;
  }

  /* ---------- confirmación ---------- */

  function askConfirm(name) {
    return new Promise(function (resolve) {
      var layer = document.createElement("div");
      layer.className = "confirm";
      layer.innerHTML =
        '<div class="confirm__box" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmText">' +
          '<p class="confirm__tag">Quitar de la carta</p>' +
          '<h2 class="confirm__title" id="confirmTitle"></h2>' +
          '<p class="confirm__text" id="confirmText">Dejará de aparecer en la ' + cardLabel + '. Puedes deshacerlo justo después.</p>' +
          '<div class="confirm__actions">' +
            '<button type="button" class="confirm__cancel">Cancelar</button>' +
            '<button type="button" class="confirm__ok">Eliminar</button>' +
          "</div>" +
        "</div>";

      var box = layer.firstChild;
      box.querySelector(".confirm__title").textContent = "\u00bfEliminar \u201c" + name + "\u201d?";

      var cancel = box.querySelector(".confirm__cancel");
      var ok = box.querySelector(".confirm__ok");
      var previous = document.activeElement;
      var closed = false;

      function onKey(event) {
        if (event.key === "Escape") {
          event.preventDefault();
          close(false);
        } else if (event.key === "Tab") {
          if (event.shiftKey && document.activeElement === cancel) {
            event.preventDefault();
            ok.focus();
          } else if (!event.shiftKey && document.activeElement === ok) {
            event.preventDefault();
            cancel.focus();
          }
        }
      }

      function close(result) {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKey, true);
        layer.remove();
        document.body.classList.remove("is-locked");
        if (previous && previous.focus) previous.focus();
        resolve(result);
      }

      cancel.addEventListener("click", function () { close(false); });
      ok.addEventListener("click", function () { close(true); });
      layer.addEventListener("click", function (event) {
        if (event.target === layer) close(false);
      });

      document.addEventListener("keydown", onKey, true);
      document.body.classList.add("is-locked");
      document.body.appendChild(layer);
      cancel.focus();
    });
  }

  /* ---------- PIN ---------- */

  function lockScreen(message) {
    app.innerHTML = "";
    var box = document.createElement("form");
    box.className = "lock";
    box.innerHTML =
      '<img src="assets/img/logo.svg" alt="" aria-hidden="true">' +
      "<h1>Panel de la carta</h1>" +
      "<p>Escribe el PIN del restaurante para cambiar precios, fotos y platos.</p>" +
      '<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="PIN" placeholder="••••">' +
      '<button type="submit">Entrar</button>';
    if (message) {
      var note = document.createElement("p");
      note.className = "lock__error";
      note.textContent = message;
      box.appendChild(note);
    }
    var input = box.querySelector("input");

    box.addEventListener("submit", function (event) {
      event.preventDefault();
      if (input.value.trim() === PIN) {
        try { sessionStorage.setItem(UNLOCKED, "1"); } catch (error) {}
        start();
      } else {
        input.value = "";
        var old = box.querySelector(".lock__error");
        if (old) old.remove();
        var wrong = document.createElement("p");
        wrong.className = "lock__error";
        wrong.textContent = "PIN incorrecto.";
        box.appendChild(wrong);
        input.focus();
      }
    });

    app.appendChild(box);
    setTimeout(function () { input.focus(); }, 60);
  }

  /* ---------- fotos ---------- */

  function squareBlob(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        var size = Math.min(image.width, image.height);
        var target = Math.min(900, size);
        var canvas = document.createElement("canvas");
        canvas.width = target;
        canvas.height = target;
        var ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(
          image,
          (image.width - size) / 2, (image.height - size) / 2, size, size,
          0, 0, target, target
        );
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) { resolve(blob || file); }, "image/jpeg", 0.82);
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      image.src = url;
    });
  }

  function uploadPhoto(file, key) {
    return squareBlob(file).then(function (blob) {
      var path = "fotos/" + key.replace(/:/g, "-") + "-" + Date.now() + ".jpg";
      return fetch(base + "/storage/v1/object/" + bucket + "/" + path, {
        method: "POST",
        headers: {
          apikey: apiKey,
          Authorization: "Bearer " + apiKey,
          "Content-Type": "image/jpeg",
          "x-upsert": "true",
          "cache-control": "31536000"
        },
        body: blob
      }).then(function (response) {
        if (!response.ok) {
          return response.text().then(function (text) {
            throw new Error("HTTP " + response.status + " " + text.slice(0, 90));
          });
        }
        return base + "/storage/v1/object/public/" + bucket + "/" + path;
      });
    });
  }

  /* ---------- panel ---------- */

  function viewSections() {
    var removed = {};
    meta.removed.forEach(function (key) { removed[key] = true; });

    return menu.sections.map(function (section) {
      var items = section.items.filter(function (item) {
        return !removed[section.id + ":" + item.id];
      });
      meta.added.forEach(function (item) {
        if (item.section !== section.id) return;
        var copy = { id: item.id, name: item.name, desc: item.desc, sizeLabel: item.sizeLabel, price: item.price, img: item.img, options: item.options };
        copy.isCustom = true;
        items.push(copy);
      });
      return { id: section.id, title: section.title, items: items };
    });
  }

  function entryOf(key) {
    if (!current[key]) current[key] = {};
    return current[key];
  }

  function priceOf(key) {
    var entry = current[key];
    var fallback = defaults[key] || {};
    return entry && entry.price !== undefined ? entry.price : fallback.price;
  }

  function optionsOf(key) {
    var entry = current[key];
    var fallback = defaults[key] || {};
    return entry && Array.isArray(entry.options) && entry.options.length ? entry.options : fallback.options;
  }

  function imgOf(key) {
    var entry = current[key];
    var fallback = defaults[key] || {};
    return entry && entry.img ? entry.img : fallback.img;
  }

  function syncFlag(btn, blocked, label) {
    if (!btn) return;
    blocked = !!blocked;
    btn.classList.toggle("is-on", blocked);
    btn.textContent = blocked ? "Agotado" : "Disponible";
    btn.title = blocked ? "Toca para volver a habilitarlo en la carta" : "Toca para marcarlo como agotado";
    btn.setAttribute("aria-pressed", blocked ? "true" : "false");
    if (label) {
      btn.setAttribute("aria-label", (blocked ? "Volver a habilitar " : "Marcar como agotado ") + label);
    }
  }

  function syncChangeMark(key) {
    var row = app.querySelector('[data-key="' + key + '"]');
    if (!row) return;
    var entry = current[key] || {};
    var fallback = defaults[key] || {};
    var changed = false;
    if (entry.price !== undefined && entry.price !== fallback.price) changed = true;
    if (entry.img && entry.img !== fallback.img) changed = true;
    if (entry.options && JSON.stringify(entry.options) !== JSON.stringify(fallback.options)) changed = true;
    if (entry.blocked === true && fallback.blocked !== true) changed = true;
    row.classList.toggle("is-changed", changed);
  }

  function refreshRow(key) {
    var row = app.querySelector('[data-key="' + key + '"]');
    if (!row) return;
    var priceInput = row.querySelector("[data-price]");
    if (priceInput) priceInput.value = priceText(priceOf(key));

    var flag = row.querySelector("[data-block]");
    syncFlag(flag, !!(current[key] && current[key].blocked), row.getAttribute("data-name") || "");

    var img = row.querySelector(".row__thumb img");
    var src = photoSrc(imgOf(key));
    if (img) {
      if (src) img.src = src;
      else img.removeAttribute("src");
    } else if (src) {
      var fresh = document.createElement("img");
      fresh.src = src;
      fresh.alt = "";
      row.querySelector(".row__thumb").insertBefore(fresh, row.querySelector(".row__thumb input"));
    }

    syncChangeMark(key);
  }

  function syncCount(sectionId) {
    var panel = app.querySelector('.panel[data-section="' + sectionId + '"]');
    if (!panel) return;
    var total = panel.querySelectorAll(".row").length;
    var count = panel.querySelector(".panel__count");
    if (count) count.textContent = countText(total);
  }

  function buildRow(section, item) {
    var key = section.id + ":" + item.id;
    if (!defaults[key]) {
      defaults[key] = {
        price: item.price === undefined ? null : item.price,
        options: item.options ? item.options.map(function (option) {
          return { label: option.label, price: option.price };
        }) : null,
        img: item.img || null,
        blocked: !!item.blocked
      };
    }

    var row = document.createElement("div");
    row.className = "row";
    row.setAttribute("data-key", key);
    row.setAttribute("data-name", item.name);

    /* foto */
    var thumb = document.createElement("label");
    thumb.className = "row__thumb";
    thumb.title = "Cambiar la foto de " + item.name;
    var img = document.createElement("img");
    img.src = photoSrc(imgOf(key));
    img.alt = "";
    img.loading = "lazy";
    thumb.appendChild(img);

    var file = document.createElement("input");
    file.type = "file";
    file.accept = "image/jpeg,image/png,image/webp";
    file.setAttribute("aria-label", "Cambiar foto de " + item.name);
    file.addEventListener("change", function () {
      var picked = file.files && file.files[0];
      if (!picked) return;
      if (picked.size > 8 * 1024 * 1024) {
        showBar("La foto pesa más de 8 MB. Usa una imagen más liviana.", "error");
        file.value = "";
        return;
      }
      thumb.classList.add("is-busy");
      showBar("Subiendo la foto de " + item.name + "…", "saving");
      uploadPhoto(picked, key)
        .then(function (publicUrl) {
          entryOf(key).img = publicUrl;
          var shown = thumb.querySelector("img");
          if (shown) shown.src = publicUrl;
          dirty = true;
          syncChangeMark(key);
          return save();
        })
        .catch(function () {
          showBar("No se pudo subir la foto. Intenta de nuevo.", "error");
        })
        .then(function () {
          thumb.classList.remove("is-busy");
          file.value = "";
        });
    });
    thumb.appendChild(file);
    row.appendChild(thumb);

    /* nombre */
    var name = document.createElement("div");
    name.className = "row__name";
    name.innerHTML = esc(item.name) + (item.sizeLabel ? " <em>" + esc(item.sizeLabel) + "</em>" : "");
    if (item.desc) {
      var hint = document.createElement("span");
      hint.textContent = item.desc;
      name.appendChild(hint);
    }

    var flag = document.createElement("button");
    flag.type = "button";
    flag.className = "row__flag";
    flag.setAttribute("data-block", "1");
    syncFlag(flag, !!(current[key] && current[key].blocked), item.name);
    flag.addEventListener("click", function () {
      var entry = entryOf(key);
      if (entry.blocked) delete entry.blocked;
      else entry.blocked = true;
      syncFlag(flag, !!entry.blocked, item.name);
      onEdit(key);
    });
    name.appendChild(flag);

    if (stateKey) {
      var night = document.createElement("span");
      night.className = "row__night";
      night.textContent = badgeText;
      name.appendChild(night);
    }

    row.appendChild(name);

    /* precio */
    var priceBox = document.createElement("label");
    priceBox.className = "row__price";
    priceBox.innerHTML = "<b>$</b>";
    var input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.value = priceText(priceOf(key));
    input.setAttribute("data-price", "1");
    input.setAttribute("aria-label", "Precio de " + item.name);
    input.addEventListener("input", function () {
      entryOf(key).price = toNumber(input.value);
      onEdit(key);
    });
    input.addEventListener("blur", function () {
      var value = toNumber(input.value);
      if (value === null) delete entryOf(key).price;
      input.value = priceText(value);
      onEdit(key);
    });
    priceBox.appendChild(input);
    row.appendChild(priceBox);

    /* acciones */
    var actions = document.createElement("div");
    actions.className = "row__actions";

    var reset = document.createElement("button");
    reset.type = "button";
    reset.className = "row__reset";
    reset.title = "Volver al valor de la carta";
    reset.setAttribute("aria-label", "Restaurar " + item.name);
    reset.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    reset.addEventListener("click", function () {
      delete current[key];
      refreshRow(key);
      onEdit(key);
    });
    actions.appendChild(reset);

    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "row__del";
    remove.title = "Eliminar este plato de la carta";
    remove.setAttribute("aria-label", "Eliminar " + item.name);
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    remove.addEventListener("click", function () {
      askConfirm(item.name).then(function (confirmed) {
        if (!confirmed) return;

        if (item.isCustom) {
          var index = -1;
          meta.added.forEach(function (record, position) {
            if (record.section === section.id && record.id === item.id) index = position;
          });
          if (index > -1) {
            undoState = { type: "custom", index: index, record: meta.added[index] };
            meta.added.splice(index, 1);
          }
        } else {
          undoState = { type: "original", key: key, entry: current[key] || null };
          if (meta.removed.indexOf(key) === -1) meta.removed.push(key);
        }
        delete current[key];
        delete defaults[key];

        var node = app.querySelector('[data-key="' + key + '"]');
        if (node) node.remove();
        syncCount(section.id);

        dirty = true;
        clearTimeout(retryTimer);
        showBar("Guardando…", "saving");
        save();
      });
    });
    actions.appendChild(remove);

    row.appendChild(actions);

    /* opciones */
    var options = optionsOf(key);
    if (options && options.length) {
      var wrap = document.createElement("div");
      wrap.className = "row__opts";
      options.forEach(function (option) {
        var label = document.createElement("label");
        label.className = "row__opt";
        label.appendChild(document.createTextNode(option.label));
        var optInput = document.createElement("input");
        optInput.type = "text";
        optInput.inputMode = "decimal";
        optInput.autocomplete = "off";
        optInput.value = priceText(option.price);
        optInput.setAttribute("data-opt", option.label);
        optInput.setAttribute("aria-label", option.label + " de " + item.name);
        optInput.addEventListener("input", function () {
          entryOf(key).options = optionsFromRow(row, key);
          onEdit(key);
        });
        optInput.addEventListener("blur", function () {
          optInput.value = priceText(toNumber(optInput.value));
          onEdit(key);
        });
        label.appendChild(optInput);
        wrap.appendChild(label);
      });
      row.appendChild(wrap);
    }

    return row;
  }

  function optionsFromRow(row, key) {
    var fallback = (defaults[key] && defaults[key].options) || [];
    return Array.prototype.map.call(row.querySelectorAll("[data-opt]"), function (input, index) {
      return {
        label: (fallback[index] && fallback[index].label) || input.getAttribute("data-opt"),
        price: toNumber(input.value)
      };
    });
  }

  /* ---------- nuevo plato ---------- */

  function buildAddForm(section) {
    var form = document.createElement("form");
    form.className = "add";
    form.hidden = true;
    form.innerHTML =
      '<div class="add__grid">' +
        '<label class="add__wide">Nombre del plato<input name="name" type="text" maxlength="60" required autocomplete="off" placeholder="Ej. Parrilla mixta"></label>' +
        '<label>Precio $<input name="price" type="text" inputmode="decimal" autocomplete="off" placeholder="Opcional"></label>' +
        '<label>Tamaño<input name="size" type="text" maxlength="18" autocomplete="off" placeholder="Opcional"></label>' +
      "</div>" +
      '<label>Descripción <span>Opcional</span><textarea name="desc" rows="2" maxlength="160" placeholder="Los ingredientes o el acompañamiento"></textarea></label>' +
      '<label class="add__photo">Foto <span>Opcional · JPG, PNG o WebP</span><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>' +
      '<div class="add__actions">' +
        '<button type="button" class="add__cancel">Cancelar</button>' +
        '<button type="submit" class="add__save">Agregar a la carta</button>' +
      "</div>";

    form.querySelector(".add__cancel").addEventListener("click", function () {
      form.reset();
      form.hidden = true;
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var nameInput = form.querySelector('[name="name"]');
      var name = nameInput.value.trim();
      if (!name) {
        nameInput.focus();
        return;
      }

      var file = form.querySelector('[name="photo"]').files[0];
      if (file && file.size > 8 * 1024 * 1024) {
        showBar("La foto pesa más de 8 MB. Usa una imagen más liviana.", "error");
        return;
      }

      var id = slugify(name) + "-" + Date.now().toString(36).slice(-4);
      var key = section.id + ":" + id;
      var record = {
        section: section.id,
        id: id,
        name: name,
        sizeLabel: form.querySelector('[name="size"]').value.trim() || null,
        desc: form.querySelector('[name="desc"]').value.trim() || null,
        price: toNumber(form.querySelector('[name="price"]').value),
        img: null
      };

      var submit = form.querySelector(".add__save");
      submit.disabled = true;

      var photo = file
        ? uploadPhoto(file, key).then(function (url) {
            record.img = url;
          }).catch(function () {
            showBar("El plato se agregó sin foto: no se pudo subir la imagen.", "error");
          })
        : Promise.resolve();

      photo.then(function () {
        meta.added.push(record);
        dirty = true;
        render();

        var row = app.querySelector('[data-key="' + key + '"]');
        if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });

        showBar("Guardando…", "saving");
        save();
      });
    });

    return form;
  }

  /* ---------- render ---------- */

  function render() {
    var openPanels = {};
    Array.prototype.forEach.call(app.querySelectorAll(".panel"), function (panel) {
      openPanels[panel.getAttribute("data-section")] = panel.open;
    });

    app.innerHTML = "";

    var intro = document.createElement("div");
    intro.className = "intro";

    var title = document.createElement("h1");
    title.textContent = stateKey
      ? "Precios, fotos y platos de la " + cardLabel
      : "Precios, fotos y platos de la carta";
    intro.appendChild(title);

    /* La ayuda va plegada en el teléfono: así los precios quedan a la vista. */
    var help = document.createElement("details");
    help.className = "intro__help";
    help.open = !window.matchMedia || window.matchMedia("(min-width: 641px)").matches;
    help.innerHTML = "<summary>Cómo se usa</summary>" + (stateKey
      ? "<p>Estos platos aparecen solo en la <strong>" + cardLabel + "</strong>, cada uno con su precio. Escribe el precio en dólares y toca la foto para cambiarla; con <strong>Agregar plato</strong> sumas uno nuevo al final de su sección y con el basurero lo quitas. Se guarda solo y la " + cardLabel + " se actualiza en segundos. Deja el precio vacío para mostrar <code>Consultar</code>.</p>" +
        "<p>Si un plato se agota, toca su etiqueta <strong>Disponible</strong> para ponerlo en <strong>Agotado</strong>: la " + cardLabel + " lo muestra agotado. Tócala otra vez para volver a habilitarlo.</p>" +
        (stateKey === "__desayunos__"
          ? "<p>La carta de desayunos también aparece en <strong>domicilios</strong>: allí se puede pedir de 6:30 a. m. a 11:00 a. m.</p>"
          : "")
      : "<p>Escribe el precio en dólares y toca la foto de un plato para cambiarla. Con el botón <strong>Agregar plato</strong> sumas uno nuevo al final de su sección y con el basurero lo quitas de la carta. Se guarda solo y la carta de las mesas se actualiza en segundos. Deja el precio vacío para mostrar <code>Consultar</code>.</p>" +
        "<p>Si un plato se agota, toca su etiqueta <strong>Disponible</strong> para ponerlo en <strong>Agotado</strong>: deja de poder pedirse en domicilios y se muestra agotado en la carta. Tócala otra vez para volver a habilitarlo.</p>" +
        "<p>En <strong>Carta de domicilios</strong> ajustas el WhatsApp, el horario del negocio, la hora en que se habilita la carta de la noche, el mínimo, el envío (que se confirma por WhatsApp según la distancia y la hora) y los textos de pago. Los platos y los precios son los mismos para la carta de mesas y la de domicilios.</p>");
    intro.appendChild(help);

    app.appendChild(intro);

    if (domi && !stateKey) app.appendChild(buildDomiPanel(openPanels.domicilios));
    if (!stateKey) app.appendChild(buildQrPanel(openPanels.qr));
    if (!stateKey) app.appendChild(buildPedsPanel(openPanels.pedidos));

    viewSections().forEach(function (section, index) {
      var panel = document.createElement("details");
      panel.className = "panel";
      panel.setAttribute("data-section", section.id);
      panel.open = openPanels[section.id] !== undefined ? openPanels[section.id] : index < 1;

      var head = document.createElement("summary");
      head.className = "panel__head";
      head.innerHTML =
        '<svg class="panel__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<span class="panel__title">' + esc(section.title) + "</span>" +
        '<span class="panel__count">' + countText(section.items.length) + "</span>";
      panel.appendChild(head);

      var body = document.createElement("div");
      body.className = "panel__body";
      section.items.forEach(function (item) {
        body.appendChild(buildRow(section, item));
      });
      panel.appendChild(body);

      var foot = document.createElement("div");
      foot.className = "panel__foot";
      var openForm = document.createElement("button");
      openForm.type = "button";
      openForm.className = "add-btn";
      openForm.innerHTML = '<span aria-hidden="true">+</span> Agregar plato';
      var form = buildAddForm(section);

      openForm.addEventListener("click", function () {
        form.hidden = !form.hidden;
        if (!form.hidden) {
          var field = form.querySelector('[name="name"]');
          if (field) field.focus();
        }
      });

      foot.appendChild(openForm);
      panel.appendChild(foot);
      panel.appendChild(form);
      app.appendChild(panel);
    });
  }

  /* ---------- guardado ---------- */

  function payload() {
    var out = {};

    if (domi && !stateKey) out.__domicilios__ = JSON.parse(JSON.stringify(domi));

    if (meta.removed.length || meta.added.length) {
      out.__loboburguer__ = {
        removed: meta.removed.slice(),
        added: meta.added.map(function (record) { return record; })
      };
    }

    rowNodes().forEach(function (row) {
      var key = row.getAttribute("data-key");
      var fallback = defaults[key] || { price: null, options: null, img: null };
      var entry = current[key] || {};
      var price = entry.price !== undefined ? entry.price : fallback.price;

      var optInputs = row.querySelectorAll("[data-opt]");
      var options = null;
      if (optInputs.length) options = optionsFromRow(row, key);

      var img = entry.img && entry.img !== fallback.img ? entry.img : null;

      var priceChanged = price !== fallback.price;
      var optionsChanged = options && JSON.stringify(options) !== JSON.stringify(fallback.options);
      var blocked = entry.blocked === true;
      var blockedChanged = blocked !== !!fallback.blocked;

      if (priceChanged || optionsChanged || img || blockedChanged) {
        var item = { price: price };
        if (img) item.img = img;
        if (optionsChanged) item.options = options;
        if (blocked) item.blocked = true;
        out[key] = item;
      }
    });

    /* Las cartas extra y el QR viven en la misma fila: al guardar la de día
       hay que devolverlos tal cual para no borrarlos. */
    if (!stateKey) {
      ["__noche__", "__desayunos__"].forEach(function (key) {
        if (current[key] && typeof current[key] === "object") {
          out[key] = JSON.parse(JSON.stringify(current[key]));
        }
      });
      out.__qr__ = { link: qr.link };
    }

    return out;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 900);
  }

  function onEdit(key) {
    if (key) syncChangeMark(key);
    var next = payload();
    if (JSON.stringify(next) === JSON.stringify(saved)) return;
    dirty = true;
    clearTimeout(retryTimer);
    showBar("Guardando…", "saving");
    scheduleSave();
  }

  function save() {
    if (!base || !apiKey) {
      showBar("Falta configurar Supabase en assets/config.js.", "error");
      return Promise.resolve();
    }
    if (saving) {
      queued = true;
      return Promise.resolve();
    }

    saving = true;
    var sent = payload();
    var body = sent;
    if (stateKey) {
      body = JSON.parse(JSON.stringify(root || {}));
      body[stateKey] = sent;
    }

    return fetch(base + "/rest/v1/menu_state?on_conflict=id", {
      method: "POST",
      headers: {
        apikey: apiKey,
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify([{ id: stateId, state: body }])
    })
      .then(function (response) {
        if (!response.ok) {
          return response.text().then(function (text) {
            throw new Error("HTTP " + response.status + " " + text.slice(0, 120));
          });
        }
        dirty = false;
        saved = JSON.parse(JSON.stringify(sent));
        if (stateKey) root = JSON.parse(JSON.stringify(body));
        clearTimeout(retryTimer);
        showBar("Guardado. La carta ya muestra los cambios.", "ok", undoState ? 6000 : 2600);
      })
      .catch(function () {
        dirty = true;
        showBar("No se pudo guardar. Revisa la conexión y reintenta.", "error");
        clearTimeout(retryTimer);
        retryTimer = setTimeout(function () { if (dirty) save(); }, 8000);
      })
      .then(function () {
        saving = false;
        if (queued) {
          queued = false;
          save();
        }
      });
  }

  retryBtn.addEventListener("click", function () {
    clearTimeout(retryTimer);
    save();
  });

  undoBtn.addEventListener("click", function () {
    if (!undoState) return;
    if (undoState.type === "custom") {
      meta.added.splice(undoState.index, 0, undoState.record);
    } else {
      meta.removed = meta.removed.filter(function (key) { return key !== undoState.key; });
      if (undoState.entry) current[undoState.key] = undoState.entry;
    }
    undoState = null;
    render();
    dirty = true;
    clearTimeout(retryTimer);
    showBar("Guardando…", "saving");
    save();
  });

  window.addEventListener("online", function () {
    if (dirty) {
      clearTimeout(retryTimer);
      save();
    }
  });

  window.addEventListener("beforeunload", function (event) {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });

  /* ---------- arranque ---------- */

  function start() {
    if (started) return;
    started = true;

    var endpoint = base + "/rest/v1/menu_state?id=eq." + encodeURIComponent(stateId) + "&select=state";

    /* Si la red se queda colgada, a los 6 segundos el panel abre igual con la
       carta de los archivos: nadie se queda mirando "Cargando la carta…". */
    var controller = "AbortController" in window ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, 6000);

    var load = base && apiKey
      ? fetch(endpoint, {
          headers: { apikey: apiKey, Authorization: "Bearer " + apiKey, Accept: "application/json" },
          cache: "no-store",
          signal: controller ? controller.signal : undefined
        }).then(function (response) {
          clearTimeout(timer);
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        }).then(function (rows) {
          var state = rows && rows[0] && rows[0].state;
          return state && typeof state === "object" ? state : {};
        })
      : Promise.reject(new Error("sin configuracion"));

    showBar("Cargando la carta…", "saving");

    load
      .catch(function () { return null; })
      .then(function (state) {
        clearTimeout(timer);
        root = state && typeof state === "object" ? state : {};
        if (stateKey) {
          var nested = root[stateKey];
          current = nested && typeof nested === "object" ? JSON.parse(JSON.stringify(nested)) : {};
          domi = null;
        } else {
          current = root;
          domi = normalizeDomi(current.__domicilios__);
          current.__domicilios__ = domi;
          qr = normalizeQr(current.__qr__);
          current.__qr__ = { link: qr.link };
        }
        meta = normalizeMeta(current.__loboburguer__);
        saved = JSON.parse(JSON.stringify(current));
        render();
        if (state) hideBar();
        else {
          showBar("Sin conexión: los cambios no se están guardando.", "error");
        }
      });
  }

  var unlocked = false;
  try { unlocked = sessionStorage.getItem(UNLOCKED) === "1"; } catch (error) {}

  if (unlocked) start();
  else lockScreen();
})();
