// =========================================================
// PÁGINA DE VOTAR (index.html)
// Las fotos y opciones vienen del propio HTML.
// En Firestore solo se guarda el voto: encuestas/{id}/votos/{usuario}
// =========================================================
import { el, dos, crearCarrusel, cabecera, cargando } from "./comun.js";

const app = document.getElementById("app");
const esPrevia = new URLSearchParams(location.search).has("preview");

iniciar();

async function iniciar() {
  // 1. Leer la encuesta (del HTML, o del panel admin si es vista previa)
  let datos = null;
  try {
    datos = esPrevia
      ? JSON.parse(localStorage.getItem("encuesta-preview"))
      : JSON.parse(document.getElementById("datos-encuesta").textContent);
  } catch (e) {}

  if (!datos || !datos.opciones || !datos.opciones.length) {
    app.append(el("div", { class: "panel meta" }, [
      el("h2", { style: "font-size:2.4rem", text: "Próximamente" }),
      el("p", { text: "Todavía no hay ninguna encuesta publicada." })
    ]));
    return;
  }
  document.title = datos.titulo || "Encuesta";

  if (esPrevia) { pintarEncuesta(datos, null); return; }

  // 2. Conectar con Firebase (usuario anónimo = 1 voto por navegador)
  cargando(app, "Cargando…");
  let fb;
  try {
    fb = await conectar();
  } catch (e) {
    console.error(e);
    return pintarError("No se pudo conectar. Revisa tu conexión y recarga la página.");
  }

  try {
    // ¿Votación cerrada?
    const info = await fb.getDoc(fb.doc(fb.db, "encuestas", datos.id));
    if (info.exists() && info.data().cerrada) return pintarCerrada(datos);

    // ¿Ya votó?
    const miVoto = await fb.getDoc(fb.doc(fb.db, "encuestas", datos.id, "votos", fb.uid));
    if (miVoto.exists()) return pintarGracias(datos, miVoto.data().opcionNombre);
  } catch (e) {
    console.error(e);
    return pintarError("No se pudo cargar la votación. Recarga la página.");
  }

  pintarEncuesta(datos, fb);
}

async function conectar() {
  const [{ db, auth }, fs, au] = await Promise.all([
    import("./firebase.js"),
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js"),
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js")
  ]);
  const usuario = await new Promise((resolver, rechazar) => {
    const parar = au.onAuthStateChanged(auth, u => {
      if (u) { parar(); resolver(u); }
      else au.signInAnonymously(auth).catch(rechazar);
    });
  });
  return { db, uid: usuario.uid, ...fs };
}

/* ---------- Encuesta ---------- */
function pintarEncuesta(datos, fb) {
  app.innerHTML = "";
  if (esPrevia) {
    app.append(el("div", { class: "aviso" }, [
      el("span", { text: "Vista previa: los votos no se envían." }),
      el("button", { class: "btn", type: "button", text: "Cerrar", onclick: () => window.close() })
    ]));
  }
  app.append(cabecera(datos));

  let elegida = null;
  const grid = el("div", { class: "grid-opciones" });
  const textoBoton = el("span", { text: "Enviar voto →" });
  const boton = el("button", { class: "btn btn-primario", type: "button", disabled: true }, [textoBoton]);
  const estadoTxt = el("div", { class: "estado", text: "Elige una opción para votar" });

  datos.opciones.forEach((op, i) => {
    const radio = el("input", { type: "radio", name: "opcion", value: op.id, "aria-label": op.nombre });
    const chip = el("span", { class: "chip", text: "ELEGIR" });
    const tarjeta = el("div", {
      class: "opcion", style: "animation-delay:" + (i * 70) + "ms",
      onclick: e => {
        if (e.target.closest(".flecha") || radio.checked) return;
        radio.checked = true;
        radio.dispatchEvent(new Event("change"));
      }
    }, [
      el("div", { class: "dorsal", text: dos(i + 1) }),
      crearCarrusel(op.fotos),
      el("div", { class: "opcion-pie" }, [
        radio,
        el("div", {}, [
          el("div", { class: "opcion-nombre", text: op.nombre || "Sin nombre" }),
          el("div", { class: "opcion-fotos", text: op.fotos.length + (op.fotos.length === 1 ? " foto" : " fotos") })
        ]),
        chip
      ])
    ]);
    if (op.fotos.length > 1) tarjeta.classList.add("tiene-barras");

    radio.addEventListener("change", () => {
      elegida = op;
      grid.querySelectorAll(".opcion").forEach(t => {
        t.classList.remove("elegida");
        t.querySelector(".chip").textContent = "ELEGIR";
      });
      tarjeta.classList.add("elegida");
      chip.textContent = "✓ ELEGIDA";
      boton.disabled = false;
      estadoTxt.innerHTML = "";
      estadoTxt.append("Tu elección: ", el("b", { text: op.nombre || "Sin nombre" }));
    });
    grid.append(tarjeta);
  });

  // Nombre opcional
  let inputNombre = null;
  if (datos.pedirNombre) {
    inputNombre = el("input", { type: "text", maxlength: "80", placeholder: "Escribe tu nombre", autocomplete: "name" });
  }

  boton.addEventListener("click", async () => {
    if (!elegida) return;
    const nombre = inputNombre ? inputNombre.value.trim() : "";
    if (inputNombre && !nombre) { inputNombre.focus(); alert("Escribe tu nombre para votar."); return; }

    if (esPrevia) { pintarGracias(datos, elegida.nombre); return; }

    boton.disabled = true; textoBoton.textContent = "Enviando…";
    try {
      await fb.setDoc(fb.doc(fb.db, "encuestas", datos.id, "votos", fb.uid), {
        opcionId: elegida.id,
        opcionNombre: elegida.nombre || "",
        nombre,
        fecha: fb.serverTimestamp()
      });
      pintarGracias(datos, elegida.nombre);
    } catch (e) {
      console.error(e);
      // Si ya existía el voto o la votación se cerró, las reglas lo rechazan
      alert("No se pudo registrar el voto. Puede que ya hayas votado o que la votación esté cerrada.");
      boton.disabled = false; textoBoton.textContent = "Enviar voto →";
    }
  });

  app.append(grid);
  if (inputNombre) {
    app.append(el("div", { class: "campo campo-nombre" }, [el("label", { text: "Tu nombre" }), inputNombre]));
  }
  app.append(el("div", { class: "zona-enviar" }, [boton, estadoTxt]));
}

/* ---------- Pantallas finales ---------- */
function pintarGracias(datos, nombre) {
  app.innerHTML = "";
  app.append(cabecera(datos), el("div", { class: "panel meta" }, [
    el("div", { class: "cuadros" }),
    el("h2", { text: "¡Meta!" }),
    el("p", {}, ["Voto registrado: ", el("b", { text: nombre || "" })]),
    el("p", { style: "margin-top:8px;color:var(--suave)", text: "Gracias por participar." })
  ]));
  window.scrollTo(0, 0);
}

function pintarCerrada(datos) {
  app.innerHTML = "";
  app.append(cabecera(datos), el("div", { class: "panel meta" }, [
    el("div", { class: "cuadros" }),
    el("h2", { text: "Votación cerrada" }),
    el("p", { text: "Gracias por tu interés. Esta votación ya no acepta votos." })
  ]));
}

function pintarError(msg) {
  app.innerHTML = "";
  app.append(el("div", { class: "panel" }, [el("p", { style: "margin:0", text: msg })]));
}
