// =========================================================
// Funciones compartidas por la página de votar y el panel admin
// =========================================================

// Bloque del index.html donde viven la encuesta y las fotos
export const RE_DATOS = /(<script type="application\/json" id="datos-encuesta">)([\s\S]*?)(<\/script>)/;

export function extraerDatos(htmlTexto) {
  const m = htmlTexto.match(RE_DATOS);
  if (!m) return null;
  try { return JSON.parse(m[2]); } catch (e) { return null; }
}

// Convierte la encuesta a texto seguro para meterlo dentro de <script>
export function serializar(datos) {
  return JSON.stringify(datos).replace(/</g, "\\u003c");
}

export function nuevoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Crea un elemento: el("div", {class: "x", onclick: fn}, [hijos])
export function el(tag, attrs, hijos) {
  const n = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "text") n.textContent = v;
    else if (k === "style") n.style.cssText = v;
    else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
  }
  (hijos || []).forEach(h => h != null && h !== false && n.append(h));
  return n;
}

export const dos = n => String(n).padStart(2, "0");

export function cargando(contenedor, texto) {
  contenedor.innerHTML = "";
  contenedor.append(el("div", { class: "cargando", text: texto || "Cargando…" }));
}

let tToast;
export function toast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = el("div", { class: "toast" }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add("ver");
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove("ver"), 2400);
}

// Reduce y comprime la foto para que el HTML no pese demasiado
export function comprimirFoto(archivo, tamMax = 1200, calidad = 0.82) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, tamMax / Math.max(img.width, img.height));
      const w = Math.round(img.width * k), h = Math.round(img.height * k);
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolver(c.toDataURL("image/jpeg", calidad));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error("No se pudo leer " + archivo.name)); };
    img.src = url;
  });
}

// Cabecera deportiva de la encuesta
export function cabecera(d) {
  const palabras = (d.titulo || "").trim().split(/\s+/);
  const ultima = palabras.length > 1 ? palabras.pop() : null;
  const h1 = el("h1", {}, [palabras.join(" ") + (ultima ? " " : ""), ultima ? el("span", { class: "marca", text: ultima }) : null]);
  const disc = (d.disciplinas || "").split(",").map(s => s.trim()).filter(Boolean);

  return el("header", { class: "hero" }, [
    d.etiqueta ? el("div", { class: "eyebrow" }, [el("span", { class: "pulso" }), d.etiqueta]) : null,
    h1,
    d.pregunta ? el("p", { class: "pregunta", text: d.pregunta }) : null,
    disc.length ? el("div", { class: "disciplinas" }, disc.map(x => el("span", { text: x }))) : null
  ]);
}

// Carrusel de fotos con barras de progreso, flechas y deslizamiento
export function crearCarrusel(fotos) {
  if (!fotos || !fotos.length) return el("div", { class: "carrusel" }, [el("div", { class: "sin-fotos", text: "Sin fotos" })]);

  const pista = el("div", { class: "pista" },
    fotos.map((src, i) => el("img", { src, alt: "Foto " + (i + 1), loading: "lazy", draggable: "false" })));
  const caja = el("div", { class: "carrusel" }, [pista]);
  const actual = () => Math.round(pista.scrollLeft / (pista.clientWidth || 1));

  caja.append(el("button", { class: "ampliar", type: "button", "aria-label": "Ver en grande", title: "Ver en grande", text: "⤢",
    onclick: e => { e.preventDefault(); e.stopPropagation(); abrirVisor(fotos, actual()); } }));

  if (fotos.length > 1) {
    const barras = el("div", { class: "barras" }, fotos.map((_, i) => el("span", { class: i === 0 ? "activo" : "" })));
    const contador = el("div", { class: "contador", text: "01 / " + dos(fotos.length) });
    const mover = d => pista.scrollBy({ left: d * pista.clientWidth });
    caja.classList.add("tiene-barras");
    caja.append(
      barras,
      el("button", { class: "flecha izq", type: "button", "aria-label": "Anterior", text: "‹",
        onclick: e => { e.preventDefault(); e.stopPropagation(); mover(-1); } }),
      el("button", { class: "flecha der", type: "button", "aria-label": "Siguiente", text: "›",
        onclick: e => { e.preventDefault(); e.stopPropagation(); mover(1); } }),
      contador
    );
    pista.addEventListener("scroll", () => {
      const i = actual();
      [...barras.children].forEach((b, j) => b.classList.toggle("activo", j <= i));
      contador.textContent = dos(i + 1) + " / " + dos(fotos.length);
    }, { passive: true });
  }
  return caja;
}

// Visor a pantalla completa para ver los detalles de cada foto
export function abrirVisor(fotos, inicio) {
  let i = inicio || 0;
  const img = el("img", { alt: "" });
  const contador = el("div", { class: "contador" });
  const pintar = () => { img.src = fotos[i]; contador.textContent = dos(i + 1) + " / " + dos(fotos.length); };
  const mover = d => { i = (i + d + fotos.length) % fotos.length; pintar(); };

  const cerrar = () => { visor.remove(); document.removeEventListener("keydown", teclas); document.body.style.overflow = ""; };
  const teclas = e => {
    if (e.key === "Escape") cerrar();
    else if (e.key === "ArrowRight") mover(1);
    else if (e.key === "ArrowLeft") mover(-1);
  };

  const visor = el("div", { class: "visor", onclick: e => { if (e.target === visor) cerrar(); } }, [
    img,
    el("button", { class: "btn cerrar", type: "button", text: "✕ Cerrar", onclick: cerrar }),
    fotos.length > 1 ? el("button", { class: "flecha izq", type: "button", "aria-label": "Anterior", text: "‹", onclick: () => mover(-1) }) : null,
    fotos.length > 1 ? el("button", { class: "flecha der", type: "button", "aria-label": "Siguiente", text: "›", onclick: () => mover(1) }) : null,
    fotos.length > 1 ? contador : null
  ]);

  // Deslizar con el dedo en el móvil
  let x0 = null;
  visor.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  visor.addEventListener("touchend", e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1);
    x0 = null;
  });

  pintar();
  document.body.append(visor);
  document.body.style.overflow = "hidden";
  document.addEventListener("keydown", teclas);
}
