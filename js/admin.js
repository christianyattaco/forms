// =========================================================
// PANEL DE ADMINISTRADOR (admin.html)
//  - Crear: arma la encuesta y descarga un index.html con las fotos dentro.
//  - Resultados: lee los votos de Firestore en tiempo real.
// =========================================================
import { db, auth } from "./firebase.js";
import { ADMIN_EMAILS } from "./config.js";
import {
  collection, doc, getDocs, onSnapshot, setDoc, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  el, dos, cargando, toast, comprimirFoto, extraerDatos, serializar, nuevoId, RE_DATOS
} from "./comun.js";

const app = document.getElementById("app");
const CLAVE_BORRADOR = "encuesta-admin-borrador";

let usuario = null;
let plantilla = null;     // texto del index.html publicado
let publicada = null;     // encuesta que hay ahora en index.html
let estado = null;        // encuesta que se está editando
let limpiezas = [];       // listeners de Firestore que hay que cerrar al cambiar de pestaña

const esAdmin = u => !!u && !u.isAnonymous && !!u.email &&
  ADMIN_EMAILS.map(e => e.toLowerCase()).includes(u.email.toLowerCase());

/* =========================================================
   ACCESO
   ========================================================= */
cargando(app);
onAuthStateChanged(auth, async u => {
  usuario = u;
  if (!esAdmin(u)) return pintarLogin(u);
  if (!estado) await cargarPlantilla();
  ruta();
});
window.addEventListener("hashchange", ruta);

function pintarLogin(u) {
  cerrarListeners();
  app.innerHTML = "";
  const email = el("input", { type: "email", autocomplete: "username", required: true });
  const pass = el("input", { type: "password", autocomplete: "current-password", required: true });
  const error = el("p", { class: "error" });
  if (u && !u.isAnonymous) error.textContent = "La cuenta " + u.email + " no tiene acceso de administrador.";

  const form = el("form", { class: "panel", onsubmit: async e => {
    e.preventDefault();
    error.textContent = "";
    boton.disabled = true;
    try { await signInWithEmailAndPassword(auth, email.value.trim(), pass.value); }
    catch (err) { error.textContent = "Correo o contraseña incorrectos."; boton.disabled = false; }
  } }, [
    el("div", { class: "campo" }, [el("label", { text: "Correo" }), email]),
    el("div", { class: "campo" }, [el("label", { text: "Contraseña" }), pass]),
    error
  ]);
  const boton = el("button", { class: "btn btn-primario", type: "submit", text: "Entrar →" });
  form.append(boton);

  app.append(el("div", { class: "login" }, [
    el("div", { class: "eyebrow" }, [el("span", { class: "pulso" }), "Panel de administrador"]),
    el("h1", {}, ["Acceso ", el("span", { class: "marca", text: "admin" })]),
    form
  ]));
}

/* =========================================================
   NAVEGACIÓN
   ========================================================= */
function ruta() {
  if (!esAdmin(usuario)) return;
  cerrarListeners();
  const pestaña = location.hash === "#resultados" ? "resultados" : "crear";
  app.innerHTML = "";
  app.append(barraSuperior(pestaña));
  const cuerpo = el("div");
  app.append(cuerpo);
  if (pestaña === "resultados") pintarResultados(cuerpo);
  else pintarEditor(cuerpo);
}

function barraSuperior(activa) {
  return el("div", {}, [
    el("div", { class: "topbar" }, [
      el("div", { class: "logo-admin" }, ["Panel ", el("span", { text: "admin" })]),
      el("div", { class: "usuario" }, [
        usuario.email,
        el("button", { class: "btn", type: "button", text: "Salir", onclick: () => signOut(auth) })
      ])
    ]),
    el("nav", { class: "tabs" }, [
      el("a", { class: "tab" + (activa === "crear" ? " activa" : ""), href: "#crear", text: "Crear encuesta" }),
      el("a", { class: "tab" + (activa === "resultados" ? " activa" : ""), href: "#resultados", text: "Resultados" })
    ])
  ]);
}

function cerrarListeners() { limpiezas.forEach(f => f()); limpiezas = []; }

/* =========================================================
   PLANTILLA: el index.html publicado
   ========================================================= */
async function cargarPlantilla() {
  try {
    const r = await fetch("index.html", { cache: "no-store" });
    plantilla = await r.text();
    if (!RE_DATOS.test(plantilla)) plantilla = null;
  } catch (e) { plantilla = null; }
  publicada = plantilla ? extraerDatos(plantilla) : null;

  let borrador = null;
  try { borrador = JSON.parse(localStorage.getItem(CLAVE_BORRADOR)); } catch (e) {}
  estado = borrador || (publicada ? structuredClone(publicada) : encuestaNueva());
}

function encuestaNueva() {
  return {
    id: nuevoId(),
    etiqueta: "Votación abierta",
    titulo: "Elige tu equipación",
    pregunta: "Desliza las fotos de cada opción y vota por tu favorita.",
    disciplinas: "Nadar, Pedalear, Correr",
    pedirNombre: false,
    opciones: [opcionNueva("Opción A"), opcionNueva("Opción B")]
  };
}
function opcionNueva(nombre) { return { id: nuevoId(), nombre, fotos: [] }; }

let tBorrador;
function guardarBorrador() {
  clearTimeout(tBorrador);
  tBorrador = setTimeout(() => {
    try { localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(estado)); }
    catch (e) { /* con muchas fotos puede no caber: no pasa nada, descarga el HTML */ }
  }, 400);
}

/* =========================================================
   PESTAÑA CREAR
   ========================================================= */
function pintarEditor(cuerpo) {
  cuerpo.innerHTML = "";

  if (!plantilla) {
    cuerpo.append(el("div", { class: "nota" }, [
      el("span", { text: "No se pudo leer index.html. Abre el panel desde tu web (GitHub Pages) o con un servidor local, no haciendo doble clic en el archivo." })
    ]));
  }

  const esLaPublicada = publicada && publicada.id === estado.id;
  cuerpo.append(el("div", { class: "nota" }, [
    el("span", { text: esLaPublicada
      ? "Estás editando la encuesta publicada. Si cambias fotos o textos, los votos se mantienen."
      : "Estás creando una encuesta NUEVA. Al publicarla, empezará con 0 votos." }),
    el("span", {}, [
      publicada && !esLaPublicada ? el("button", { class: "btn", type: "button", text: "Cargar la publicada",
        onclick: () => { estado = structuredClone(publicada); guardarBorrador(); pintarEditor(cuerpo); } }) : null,
      " ",
      el("button", { class: "btn btn-peligro", type: "button", text: "Nueva encuesta",
        onclick: () => {
          if (!confirm("¿Empezar una encuesta nueva? Tendrá votos separados de la actual.")) return;
          estado = encuestaNueva(); guardarBorrador(); pintarEditor(cuerpo);
        } })
    ])
  ]));

  cuerpo.append(el("div", { class: "panel" }, [
    campoTexto("Etiqueta superior", "etiqueta", "Texto pequeño en verde sobre el título."),
    campoTexto("Título", "titulo", "La última palabra sale resaltada en verde."),
    campoTexto("Pregunta", "pregunta"),
    campoTexto("Etiquetas", "disciplinas", "Separadas por comas. Déjalo vacío si no las quieres."),
    el("label", { class: "check" }, [
      el("input", { type: "checkbox", checked: !!estado.pedirNombre,
        onchange: e => { estado.pedirNombre = e.target.checked; guardarBorrador(); } }),
      "Pedir el nombre a quien vota"
    ])
  ]));

  const grid = el("div", { class: "grid-opciones" });
  estado.opciones.forEach((op, idx) => grid.append(tarjetaEditor(op, idx, cuerpo)));
  cuerpo.append(el("h2", { text: "Opciones" }), grid);

  cuerpo.append(el("div", { class: "barra" }, [
    el("button", { class: "btn", type: "button", text: "+ Añadir opción",
      onclick: () => {
        estado.opciones.push(opcionNueva("Opción " + String.fromCharCode(65 + estado.opciones.length)));
        guardarBorrador(); pintarEditor(cuerpo);
      } }),
    el("button", { class: "btn", type: "button", text: "Vista previa", onclick: vistaPrevia }),
    el("button", { class: "btn btn-primario", type: "button", text: "Descargar index.html", onclick: descargar })
  ]));

  cuerpo.append(el("div", { class: "nota" }, [
    el("span", { text: "Para publicar: descarga el index.html, reemplaza el de tu repositorio y súbelo (git push)." })
  ]));
}

function campoTexto(etiqueta, clave, ayuda) {
  return el("div", { class: "campo" }, [
    el("label", {}, [etiqueta, ayuda ? el("div", { class: "ayuda", text: ayuda }) : null]),
    el("input", { type: "text", value: estado[clave] || "",
      oninput: e => { estado[clave] = e.target.value; guardarBorrador(); } })
  ]);
}

function tarjetaEditor(op, idx, cuerpo) {
  const miniaturas = el("div", { class: "miniaturas" });

  op.fotos.forEach((src, i) => {
    miniaturas.append(el("div", { class: "mini" }, [
      el("img", { src, alt: "" }),
      el("button", { type: "button", title: "Quitar foto", text: "×",
        onclick: () => { op.fotos.splice(i, 1); guardarBorrador(); pintarEditor(cuerpo); } })
    ]));
  });

  const entrada = el("input", { type: "file", accept: "image/*", multiple: true,
    onchange: async e => {
      const archivos = [...e.target.files];
      if (!archivos.length) return;
      etiquetaSubir.firstChild.textContent = "Cargando…";
      for (const f of archivos) {
        try { op.fotos.push(await comprimirFoto(f)); }
        catch (err) { alert(err.message); }
      }
      guardarBorrador(); pintarEditor(cuerpo);
    } });
  const etiquetaSubir = el("label", { class: "subir" }, ["+ Subir fotos", entrada]);
  miniaturas.append(etiquetaSubir);

  return el("div", { class: "panel" }, [
    el("div", { class: "fila-opcion" }, [
      el("span", { class: "dorsal-mini", text: dos(idx + 1) }),
      el("input", { type: "text", value: op.nombre, placeholder: "Nombre de la opción",
        oninput: e => { op.nombre = e.target.value; guardarBorrador(); } }),
      el("button", { class: "btn btn-peligro", type: "button", title: "Eliminar opción", text: "✕",
        onclick: () => {
          if (!confirm("¿Eliminar \"" + (op.nombre || "esta opción") + "\" y sus fotos?")) return;
          estado.opciones.splice(idx, 1); guardarBorrador(); pintarEditor(cuerpo);
        } })
    ]),
    miniaturas,
    el("div", { class: "ayuda", text: op.fotos.length + " foto(s) · se verán en carrusel en este orden" })
  ]);
}

function validar() {
  if (!estado.opciones.length) { alert("Añade al menos una opción."); return false; }
  if (estado.opciones.some(o => !o.nombre.trim())) { alert("Todas las opciones necesitan nombre."); return false; }
  return true;
}

function vistaPrevia() {
  if (!validar()) return;
  try { localStorage.setItem("encuesta-preview", JSON.stringify(estado)); }
  catch (e) { alert("Hay demasiadas fotos para la vista previa. Descarga el index.html y pruébalo directamente."); return; }
  window.open("index.html?preview", "_blank");
}

function descargar() {
  if (!validar()) return;
  if (!plantilla) { alert("No se pudo leer index.html (mira el aviso de arriba)."); return; }

  const html = plantilla.replace(RE_DATOS, (_, abre, _viejo, cierra) => abre + serializar(estado) + cierra);
  const blob = new Blob([html], { type: "text/html" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "index.html" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);

  const mb = (blob.size / 1024 / 1024).toFixed(1);
  alert("index.html descargado (" + mb + " MB).\nReemplaza el de tu repositorio y súbelo para publicarlo.");
}

/* =========================================================
   PESTAÑA RESULTADOS
   ========================================================= */
function pintarResultados(cuerpo) {
  const enc = publicada;
  if (!enc) {
    cuerpo.append(el("div", { class: "panel" }, [
      el("p", { style: "margin:0", text: "Todavía no hay ninguna encuesta publicada en index.html." })
    ]));
    return;
  }

  const refEnc = doc(db, "encuestas", enc.id);
  const refVotos = collection(db, "encuestas", enc.id, "votos");
  let votos = [];
  let cerrada = false;

  const enlace = new URL("index.html", location.href).href;

  cuerpo.append(el("h2", { text: enc.titulo || "Encuesta" }));
  const marcadores = el("div", { class: "marcadores" });
  const acciones = el("div", { class: "barra" });
  const listaRes = el("div", { class: "panel" });
  const tabla = el("div", { class: "panel tabla-wrap" });
  cuerpo.append(marcadores, acciones, listaRes, el("h2", { text: "Votos" }), tabla);

  if (estado.id !== enc.id) {
    cuerpo.prepend(el("div", { class: "nota" }, [
      el("span", { text: "Ojo: en la pestaña Crear tienes una encuesta nueva que aún no está publicada. Aquí ves los resultados de la publicada." })
    ]));
  }

  function pintar() {
    const total = votos.length;
    const cuenta = {};
    votos.forEach(v => {
      const k = enc.opciones.some(o => o.id === v.opcionId) ? v.opcionId : "otra:" + (v.opcionNombre || "?");
      cuenta[k] = (cuenta[k] || 0) + 1;
    });

    const filas = enc.opciones.map(o => ({ id: o.id, nombre: o.nombre, foto: o.fotos[0], n: cuenta[o.id] || 0 }));
    Object.keys(cuenta).filter(k => k.startsWith("otra:"))
      .forEach(k => filas.push({ id: k, nombre: k.slice(5) + " (eliminada)", foto: null, n: cuenta[k] }));
    const max = Math.max(0, ...filas.map(f => f.n));
    const lider = filas.filter(f => f.n === max && max > 0);

    // Marcadores
    marcadores.innerHTML = "";
    marcadores.append(
      marcador(String(total), "Votos totales"),
      marcador(lider.length === 1 ? lider[0].nombre : (lider.length ? "Empate" : "—"), "Va ganando"),
      el("div", { class: "marcador" }, [
        el("div", { class: "valor" }, [el("span", { class: "pill " + (cerrada ? "cerrada" : "abierta"), text: cerrada ? "Cerrada" : "Abierta" })]),
        el("div", { class: "etq", text: "Estado" })
      ])
    );

    // Acciones
    acciones.innerHTML = "";
    acciones.append(
      el("button", { class: "btn btn-primario", type: "button", text: "Copiar enlace de votación",
        onclick: async () => { try { await navigator.clipboard.writeText(enlace); toast("Enlace copiado"); } catch (e) { prompt("Copia el enlace:", enlace); } } }),
      el("button", { class: "btn", type: "button", text: cerrada ? "Abrir votación" : "Cerrar votación",
        onclick: async () => {
          try { await setDoc(refEnc, { cerrada: !cerrada, titulo: enc.titulo || "" }, { merge: true }); }
          catch (e) { alert("No se pudo cambiar el estado. Revisa las reglas de Firestore."); }
        } }),
      el("button", { class: "btn", type: "button", text: "Exportar CSV", onclick: () => exportarCSV(enc, votos) }),
      el("button", { class: "btn btn-peligro", type: "button", text: "Borrar todos los votos",
        onclick: () => borrarVotos(refVotos, total) })
    );

    // Barras
    listaRes.innerHTML = "";
    filas.sort((a, b) => b.n - a.n).forEach((f, i) => {
      const pct = total ? Math.round(f.n / total * 100) : 0;
      const relleno = el("div", { class: "relleno" });
      listaRes.append(el("div", { class: "fila-res" + (f.n === max && max > 0 ? " lider" : "") }, [
        el("div", { class: "num", text: dos(i + 1) }),
        f.foto ? el("img", { class: "thumb", src: f.foto, alt: "" }) : el("div", { class: "thumb" }),
        el("div", {}, [el("div", { class: "nombre", text: f.nombre }), el("div", { class: "pista-barra" }, [relleno])]),
        el("div", { class: "cifras" }, [el("span", { class: "pct", text: pct + "%" }), el("span", { class: "cnt", text: f.n + (f.n === 1 ? " voto" : " votos") })])
      ]));
      requestAnimationFrame(() => requestAnimationFrame(() => { relleno.style.width = pct + "%"; }));
    });

    // Tabla
    tabla.innerHTML = "";
    if (!total) { tabla.append(el("p", { style: "margin:0;color:var(--suave)", text: "Aún no hay votos." })); return; }
    const tb = el("tbody");
    [...votos].sort((a, b) => fechaMs(b) - fechaMs(a)).forEach(v => {
      tb.append(el("tr", {}, [
        el("td", { text: formatoFecha(v) }),
        el("td", { text: v.nombre || "—" }),
        el("td", { text: nombreOpcion(enc, v) })
      ]));
    });
    tabla.append(el("table", {}, [
      el("thead", {}, [el("tr", {}, [el("th", { text: "Fecha" }), el("th", { text: "Nombre" }), el("th", { text: "Opción" })])]),
      tb
    ]));
  }

  cargando(listaRes, "Cargando votos…");

  limpiezas.push(onSnapshot(refEnc, s => { cerrada = s.exists() && !!s.data().cerrada; pintar(); },
    e => console.error(e)));
  limpiezas.push(onSnapshot(refVotos, s => { votos = s.docs.map(d => ({ uid: d.id, ...d.data() })); pintar(); },
    e => {
      console.error(e);
      listaRes.innerHTML = "";
      listaRes.append(el("p", { class: "error", text: "No se pudieron leer los votos. Revisa que tu correo esté en firestore.rules." }));
    }));
}

function marcador(valor, etiqueta) {
  return el("div", { class: "marcador" }, [el("div", { class: "valor", text: valor }), el("div", { class: "etq", text: etiqueta })]);
}

const fechaMs = v => v.fecha && v.fecha.toMillis ? v.fecha.toMillis() : 0;
function formatoFecha(v) {
  const ms = fechaMs(v);
  return ms ? new Date(ms).toLocaleString("es", { dateStyle: "short", timeStyle: "short" }) : "…";
}
function nombreOpcion(enc, v) {
  const o = enc.opciones.find(o => o.id === v.opcionId);
  return o ? o.nombre : (v.opcionNombre || "?");
}

function exportarCSV(enc, votos) {
  const esc = s => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  const lineas = [["Fecha", "Nombre", "Opción"].map(esc).join(",")];
  [...votos].sort((a, b) => fechaMs(a) - fechaMs(b)).forEach(v => {
    const ms = fechaMs(v);
    lineas.push([ms ? new Date(ms).toISOString() : "", v.nombre || "", nombreOpcion(enc, v)].map(esc).join(","));
  });
  const blob = new Blob(["﻿" + lineas.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "votos.csv" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function borrarVotos(refVotos, total) {
  if (!total) return;
  if (!confirm("¿Borrar los " + total + " votos? No se puede deshacer.")) return;
  try {
    const snap = await getDocs(refVotos);
    for (let i = 0; i < snap.docs.length; i += 400) {
      const lote = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach(d => lote.delete(d.ref));
      await lote.commit();
    }
    toast("Votos borrados");
  } catch (e) {
    console.error(e);
    alert("No se pudieron borrar los votos.");
  }
}
