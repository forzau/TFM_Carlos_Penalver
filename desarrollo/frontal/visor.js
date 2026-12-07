"use strict";

const obtener = (id) => document.getElementById(id);
const mapa = obtener("mapa");
const capas = obtener("municipios");
const formulario = obtener("filtros");
const busqueda = obtener("busqueda");
const comarca = obtener("comarca");
const provincia = obtener("provincia");
const perfil = obtener("perfil");
const filtrosMultiples = [comarca, provincia, perfil];
const modoMapa = obtener("modo-mapa");
const capaInstalaciones = obtener("capa-instalaciones");
const lista = obtener("lista");
const sugerencias = obtener("sugerencias");
const tooltip = obtener("tooltip");
const formato = new Intl.NumberFormat("es-ES", { useGrouping: "always" });
const ordenar = new Intl.Collator("es-ES");
const SVG = "http://www.w3.org/2000/svg";
const SIN_PERFIL = "sin-perfil";
const MAX_COMPARACION = 3;
const CLAVE_REVISION = "recarga-cv:municipios-para-revisar";
const INDICADORES_MAPA = {
  puntos: {
    campo: "puntos_con_municipio_admitido",
    nombre: "Puntos de recarga validados",
    rangos: [0, 5, 20, 50, Infinity],
  },
  vehiculos: {
    campo: "vehiculos_distintivo_0",
    nombre: "Vehículos con Distintivo 0",
    rangos: [0, 25, 100, 300, Infinity],
  },
};
const pantallaEstrecha = window.matchMedia("(max-width: 760px)");

let datos;
let perfilesOrdenados = [];
let visibles = [];
let indiceActivo = -1;
let seleccion = null;
let mostrarLimitrofes = false;
let vista;
let vistaRegional;
let anchoMapa;
let arrastre = null;
let evitarClick = false;
const recintos = new Map();
const municipiosPorCodigo = new Map();
const comparados = new Set();
let paraRevisar = new Set();

function normalizar(texto) {
  return texto.toLocaleLowerCase("es")
    .normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function nombreMunicipio(nombre) {
  return nombre.split("/").map((variante) => variante.replace(
    /^(.+), (el|la|els|les|los|las|l')$/i,
    (_, resto, articulo) => articulo.charAt(0).toUpperCase() + articulo.slice(1)
      + (articulo.endsWith("'") ? "" : " ") + resto,
  )).join("/");
}

function etiqueta(municipio) {
  return datos.perfiles[municipio.perfil] ?? "Sin perfil";
}

function grupo(municipio) {
  return municipio.perfil ?? SIN_PERFIL;
}

function ordenarPerfilesPorParque() {
  const perfiles = Object.entries(datos.perfiles).map(([codigo, nombre]) => {
    const parque = datos.municipios.filter((municipio) => municipio.perfil === codigo)
      .map((municipio) => municipio.vehiculos_distintivo_0).filter(Number.isFinite).sort((a, b) => a - b);
    const mitad = Math.floor(parque.length / 2);
    const mediana = parque.length ? (parque[Math.floor((parque.length - 1) / 2)] + parque[mitad]) / 2 : Infinity;
    return { codigo, nombre, mediana };
  });
  perfiles.sort((a, b) => a.mediana - b.mediana);
  return [...perfiles.map(({ codigo, nombre }) => [codigo, nombre]), [SIN_PERFIL, "Sin perfil"]];
}

function punto(perfilMunicipal) {
  const marca = document.createElement("span");
  marca.className = "punto";
  marca.dataset.perfil = perfilMunicipal;
  marca.setAttribute("aria-hidden", "true");
  return marca;
}

function rangoIndicador(valor, rangos) {
  return valor == null ? "sin-dato" : String(rangos.findIndex((limite) => valor <= limite));
}

function actualizarColoresMapa() {
  const clave = modoMapa.value;
  const indicador = INDICADORES_MAPA[clave];
  const leyenda = obtener("leyenda");
  mapa.dataset.vista = leyenda.dataset.vista = clave;
  mapa.setAttribute("aria-label", indicador ? `Mapa municipal · ${indicador.nombre}` : "Mapa municipal por perfil de recarga");
  obtener("leyenda-titulo").textContent = indicador?.nombre ?? "Leyenda de perfiles";
  leyenda.replaceChildren();
  tooltip.hidden = true;

  if (!indicador) {
    for (const [codigo, nombre] of perfilesOrdenados) {
      const fila = document.createElement("li");
      fila.append(punto(codigo), document.createTextNode(nombre));
      leyenda.append(fila);
    }
    return;
  }

  const { campo, rangos } = indicador;
  for (const municipio of datos.municipios) {
    recintos.get(municipio.codigo_municipio).dataset.rango = rangoIndicador(municipio[campo], rangos);
  }
  const etiquetas = rangos.map((maximo, indice) => {
    if (indice === 0) return "0";
    const minimo = formato.format(rangos[indice - 1] + 1);
    return Number.isFinite(maximo) ? `${minimo}–${formato.format(maximo)}` : `${minimo} o más`;
  });
  for (const [rango, etiquetaRango] of [...etiquetas.entries(), ["sin-dato", "Dato no disponible"]]) {
    const fila = document.createElement("li");
    const muestra = document.createElement("span");
    muestra.className = "punto muestra-indicador";
    muestra.dataset.rango = rango;
    muestra.setAttribute("aria-hidden", "true");
    fila.append(muestra, document.createTextNode(etiquetaRango));
    leyenda.append(fila);
  }
}

function establecerVista(nuevaVista) {
  vista = nuevaVista;
  mapa.setAttribute("viewBox", [vista.x, vista.y, vista.ancho, vista.alto].join(" "));
  mapa.style.setProperty("--escala-mapa", vista.ancho / mapa.clientWidth);
  obtener("acercar").disabled = vista.alto <= vistaRegional.alto / 20;
  obtener("alejar").disabled = vista.alto >= vistaRegional.alto;
  tooltip.hidden = true;
}

function calcularVista(municipios, margen, espacioLeyenda = false) {
  const limites = municipios.map((municipio) => municipio.limites);
  const izquierda = Math.min(...limites.map(([x]) => x));
  const arriba = Math.min(...limites.map(([, y]) => y));
  const derecha = Math.max(...limites.map(([, , x]) => x));
  const abajo = Math.max(...limites.map(([, , , y]) => y));
  const ancho = derecha - izquierda;
  const alto = abajo - arriba;
  const proporcion = mapa.clientWidth / mapa.clientHeight;
  const altoVista = Math.max(alto, ancho / proporcion) * margen;
  const anchoVista = altoVista * proporcion;
  const desplazamiento = espacioLeyenda && proporcion > 1.15 ? (anchoVista - ancho) * 0.15 : 0;
  return {
    x: (izquierda + derecha - anchoVista) / 2 - desplazamiento,
    y: (arriba + abajo - altoVista) / 2,
    ancho: anchoVista,
    alto: altoVista,
  };
}

function ajustarVista() {
  if (!mapa.clientWidth || !mapa.clientHeight) return;
  const escala = vista && vista.ancho / anchoMapa;
  anchoMapa = mapa.clientWidth;
  vistaRegional = calcularVista(datos.municipios, 1.13, true);
  if (vista) {
    const ancho = escala * mapa.clientWidth;
    const alto = escala * mapa.clientHeight;
    establecerVista({ x: vista.x + (vista.ancho - ancho) / 2, y: vista.y + (vista.alto - alto) / 2, ancho, alto });
  } else {
    encuadrarTerritorio();
  }
  const mar = obtener("mar");
  const { y, alto } = vistaRegional;
  mar.setAttribute("x", Math.max(...datos.municipios.map((m) => m.limites[2])) + alto * 0.055);
  mar.setAttribute("y", y + alto * 0.59);
}

function encuadrarTerritorio() {
  if (!vistaRegional || !mapa.clientWidth || !mapa.clientHeight) return;
  const comarcas = valoresElegidos(comarca);
  if (mostrarLimitrofes) {
    establecerVista(calcularVista([seleccion, ...municipiosLimitrofes()], 1.32));
  } else if (comarcas.length) {
    establecerVista(calcularVista(municipiosDeComarcas(comarcas), 1.32));
  } else if (seleccion && capaInstalaciones.checked) {
    establecerVista(calcularVista([seleccion], 1.5));
  } else {
    establecerVista(vistaRegional);
  }
}

function zoom(factor) {
  const alto = Math.min(vistaRegional.alto, Math.max(vistaRegional.alto / 20, vista.alto * factor));
  if (alto === vistaRegional.alto) {
    establecerVista(vistaRegional);
    return;
  }
  const ancho = alto * vista.ancho / vista.alto;
  establecerVista({
    x: vista.x + (vista.ancho - ancho) / 2,
    y: vista.y + (vista.alto - alto) / 2,
    ancho,
    alto,
  });
}

function desplazarSiOculto(municipio) {
  const [x1, y1, x2, y2] = municipio.limites;
  const x = (x1 + x2) / 2;
  const y = (y1 + y2) / 2;
  if (x < vista.x || x > vista.x + vista.ancho || y < vista.y || y > vista.y + vista.alto) {
    establecerVista({ ...vista, x: x - vista.ancho / 2, y: y - vista.alto / 2 });
  }
}

function construirMapa() {
  const fragmento = document.createDocumentFragment();
  for (const municipio of datos.municipios) {
    const recinto = document.createElementNS(SVG, "path");
    recinto.setAttribute("d", municipio.trazado);
    recinto.dataset.perfil = grupo(municipio);
    recinto.classList.add("municipio");
    const aviso = avisoRecargaBreve(municipio);
    recinto.classList.toggle("con-aviso", Boolean(aviso));
    recinto.addEventListener("pointermove", (evento) => {
      if (evento.pointerType !== "mouse" || arrastre?.movido) return;
      obtener("tooltip-nombre").textContent = municipio.nombre;
      obtener("tooltip-perfil").textContent = etiqueta(municipio);
      const indicador = INDICADORES_MAPA[modoMapa.value];
      const valor = obtener("tooltip-indicador");
      valor.hidden = !indicador;
      if (indicador) valor.textContent = `${indicador.nombre}: ${textoMedida(municipio[indicador.campo])}`;
      obtener("tooltip-aviso").textContent = aviso;
      obtener("tooltip-aviso").hidden = !aviso;
      tooltip.hidden = false;
      const panel = mapa.parentElement.getBoundingClientRect();
      const x = evento.clientX - panel.left + 14;
      const y = evento.clientY - panel.top + 14;
      tooltip.style.left = Math.max(8, Math.min(x, panel.width - tooltip.offsetWidth - 8)) + "px";
      tooltip.style.top = Math.max(8, Math.min(y, panel.height - tooltip.offsetHeight - 8)) + "px";
    });
    recinto.addEventListener("pointerleave", () => { tooltip.hidden = true; });
    recinto.addEventListener("click", () => {
      if (evitarClick) return;
      if (mostrarLimitrofes && municipio !== seleccion) abrirMunicipioDesdeLista(municipio);
      else seleccionar(municipio);
      mostrarFichaEnMovil();
    });
    recintos.set(municipio.codigo_municipio, recinto);
    fragmento.append(recinto);
  }
  capas.append(fragmento);
  new ResizeObserver(ajustarVista).observe(mapa);
  ajustarVista();
}

function avisoRecargaBreve(municipio) {
  if (municipio.instalaciones_pendientes_relacionadas > 0) return "Asignación pendiente";
  if (municipio.instalaciones_ausentes_relacionadas > 0 || municipio.hay_incertidumbre_sin_localizar) {
    return "Aviso de recarga";
  }
  return "";
}

function avisoMunicipal(municipio) {
  const mensajes = [];
  if (municipio.perfil === null) {
    mensajes.push("Municipio excluido de la segmentación. Su parque domiciliado se consideró poco representativo de la demanda local.");
  }
  const pendientes = municipio.instalaciones_pendientes_relacionadas;
  if (pendientes === 1) mensajes.push("Una instalación relacionada tiene su asignación municipal pendiente.");
  if (pendientes > 1) mensajes.push(`${formato.format(pendientes)} instalaciones relacionadas tienen su asignación municipal pendiente.`);
  if (municipio.instalaciones_ausentes_relacionadas > 0) {
    mensajes.push("Hay instalaciones relacionadas con diferencias entre las copias de recarga.");
  }
  if (municipio.hay_incertidumbre_sin_localizar) {
    mensajes.push("Parte de la información de recarga está pendiente de localizar.");
  }
  return mensajes.join(" ");
}

function mostrarMedida(id, valor) {
  const campo = obtener(id);
  campo.textContent = textoMedida(valor);
  campo.classList.toggle("sin-dato", valor == null);
}

function textoMedida(valor) {
  return valor == null ? "Dato no disponible" : formato.format(valor);
}

function seleccionar(municipio) {
  if (municipio && seleccion === municipio) return;
  if (seleccion) recintos.get(seleccion.codigo_municipio).classList.remove("seleccionado");
  const estabaViendoLimitrofes = mostrarLimitrofes;
  seleccion = municipio;
  mostrarLimitrofes = false;
  actualizarLimitrofes();
  if (estabaViendoLimitrofes) pintarMapa();
  obtener("ficha-panel").hidden = !seleccion && valoresElegidos(comarca).length > 0;
  obtener("ficha-inicio").hidden = Boolean(seleccion);
  obtener("ficha").hidden = !seleccion;
  if (!seleccion) {
    obtener("anuncio-ficha").textContent = "Ficha cerrada.";
    actualizarInstalaciones();
    actualizarDispersion();
    return;
  }

  const recinto = recintos.get(municipio.codigo_municipio);
  recinto.classList.add("seleccionado");
  capas.append(recinto);
  if (vista) desplazarSiOculto(municipio);

  obtener("ficha-nombre").textContent = municipio.nombre;
  obtener("ficha-provincia").textContent = datos.provincias[municipio.codigo_provincia];
  const abrirComarca = obtener("abrir-comarca");
  abrirComarca.textContent = municipio.comarca ?? "";
  abrirComarca.hidden = !municipio.comarca;
  if (municipio.comarca) abrirComarca.setAttribute("aria-label", `Ver comarca ${municipio.comarca}`);
  const perfilFicha = obtener("ficha-perfil");
  perfilFicha.dataset.perfil = grupo(municipio);
  perfilFicha.lastElementChild.textContent = etiqueta(municipio);
  mostrarMedida("ficha-vehiculos", municipio.vehiculos_distintivo_0);
  mostrarMedida("ficha-puntos", municipio.puntos_con_municipio_admitido);
  mostrarMedida("ficha-poblacion", municipio.poblacion_total);
  const aviso = avisoMunicipal(municipio);
  obtener("ficha-aviso").textContent = aviso;
  obtener("ficha-aviso").hidden = !aviso;
  actualizarFichaEntorno(municipio);
  obtener("filtrar-perfil").hidden = municipio.perfil === null;
  actualizarAccionComparar();
  actualizarAccionRevision();
  obtener("anuncio-ficha").textContent = `Ficha de ${municipio.nombre}. ${etiqueta(municipio)}.`;
  actualizarInstalaciones();
  actualizarDispersion();
  if (capaInstalaciones.checked && !valoresElegidos(comarca).length && !estabaViendoLimitrofes) encuadrarTerritorio();
}

function municipiosLimitrofes(municipio = seleccion) {
  return (municipio?.limitrofes ?? []).map((codigo) => municipiosPorCodigo.get(codigo));
}

function sumarMedida(municipios, campo) {
  let total = 0;
  for (const municipio of municipios) {
    const valor = municipio[campo];
    if (valor == null) return null;
    total += valor;
  }
  return total;
}

function actualizarFichaEntorno(municipio) {
  const colindantes = municipiosLimitrofes(municipio);
  mostrarMedida("entorno-vehiculos-municipio", municipio.vehiculos_distintivo_0);
  mostrarMedida("entorno-puntos-municipio", municipio.puntos_con_municipio_admitido);
  mostrarMedida("entorno-vehiculos-colindantes", sumarMedida(colindantes, INDICADORES_MAPA.vehiculos.campo));
  mostrarMedida("entorno-puntos-colindantes", sumarMedida(colindantes, INDICADORES_MAPA.puntos.campo));
  obtener("entorno-colindantes").textContent = `Colindantes (${formato.format(colindantes.length)})`;
  const totalAvisos = colindantes.filter(avisoRecargaBreve).length;
  const aviso = obtener("entorno-avisos");
  aviso.hidden = !totalAvisos;
  aviso.textContent = totalAvisos === 1 ? "Hay avisos de recarga en un municipio colindante."
    : `Hay avisos de recarga en ${formato.format(totalAvisos)} municipios colindantes.`;
}

function abrirMunicipioDesdeLista(municipio) {
  for (const [filtro, valor] of [[comarca, municipio.comarca], [provincia, municipio.codigo_provincia], [perfil, grupo(municipio)]]) {
    const elegidos = valoresElegidos(filtro);
    if (elegidos.length && !elegidos.includes(valor)) marcarFiltro(filtro);
  }
  if (!municipio.indice.includes(normalizar(busqueda.value))) busqueda.value = "";
  seleccionar(municipio);
  aplicarFiltros();
}

function enfocarFichaMunicipal(municipio, abrirEntorno) {
  abrirMunicipioDesdeLista(municipio);
  if (abrirEntorno) obtener("ficha-entorno").open = true;
  obtener(abrirEntorno ? "ficha-entorno-titulo" : "ficha-titulo").focus();
}

function botonMunicipio(municipio, abrirEntorno = false) {
  const abrir = document.createElement("button");
  abrir.type = "button";
  abrir.className = "enlace-boton";
  abrir.textContent = municipio.nombre;
  abrir.addEventListener("click", () => enfocarFichaMunicipal(municipio, abrirEntorno));
  return abrir;
}

function actualizarLimitrofes() {
  const boton = obtener("ver-limitrofes");
  const listaLimitrofes = obtener("lista-limitrofes");
  boton.hidden = !seleccion?.limitrofes?.length;
  boton.setAttribute("aria-expanded", String(mostrarLimitrofes));
  boton.textContent = mostrarLimitrofes ? "Ocultar municipios colindantes" : "Ver municipios colindantes";
  obtener("limites-listado").hidden = !mostrarLimitrofes;
  listaLimitrofes.replaceChildren();
  if (!mostrarLimitrofes) return;
  const vecinos = municipiosLimitrofes().sort((a, b) => ordenar.compare(a.nombre, b.nombre));
  for (const municipio of vecinos) {
    const fila = document.createElement("li");
    const puntos = document.createElement("strong");
    puntos.textContent = textoMedida(municipio.puntos_con_municipio_admitido);
    fila.append(botonMunicipio(municipio), puntos);
    listaLimitrofes.append(fila);
  }
}

function actualizarAccionComparar() {
  const boton = obtener("comparar-municipio");
  const incluido = comparados.has(seleccion?.codigo_municipio);
  boton.disabled = !incluido && comparados.size === MAX_COMPARACION;
  boton.textContent = incluido ? "Quitar de la comparación"
    : boton.disabled ? "Comparación completa (3 de 3)" : "Añadir a comparación";
  const enlace = obtener("ir-comparacion");
  enlace.hidden = comparados.size === 0;
  enlace.textContent = `Ver comparación (${comparados.size} de ${MAX_COMPARACION})`;
}

function alternarComparacion(municipio) {
  const codigo = municipio.codigo_municipio;
  const quitar = comparados.has(codigo);
  if (!quitar && comparados.size === MAX_COMPARACION) return;
  if (quitar) comparados.delete(codigo);
  else comparados.add(codigo);
  renderizarComparacion();
  actualizarAccionComparar();
  const accion = quitar ? "Quitado de la comparación" : "Añadido a la comparación";
  obtener("anuncio-comparacion").textContent = `${municipio.nombre}. ${accion}. ${comparados.size} de ${MAX_COMPARACION} municipios.`;
}

function renderizarComparacion() {
  const panel = obtener("comparacion");
  const contenedor = obtener("comparacion-tabla");
  panel.hidden = !comparados.size;
  contenedor.replaceChildren();
  if (!comparados.size) return;
  const municipios = [...comparados].map((codigo) => municipiosPorCodigo.get(codigo));
  const tabla = document.createElement("table");
  tabla.setAttribute("aria-labelledby", "comparacion-titulo");
  const cabecera = tabla.createTHead().insertRow();
  const indicador = document.createElement("th");
  indicador.scope = "col";
  indicador.textContent = "Indicador";
  cabecera.append(indicador);
  for (const municipio of municipios) {
    const columna = document.createElement("th");
    columna.scope = "col";
    const nombre = document.createElement("span");
    nombre.textContent = municipio.nombre;
    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "enlace-boton";
    quitar.textContent = "Quitar";
    quitar.setAttribute("aria-label", `Quitar ${municipio.nombre} de la comparación`);
    quitar.addEventListener("click", () => {
      alternarComparacion(municipio);
      const destino = comparados.size ? panel : obtener(seleccion ? "comparar-municipio" : "busqueda");
      destino.focus();
    });
    columna.append(nombre, quitar);
    cabecera.append(columna);
  }
  const cuerpo = tabla.createTBody();
  for (const [titulo, leer] of [
    ["Vehículos con Distintivo 0", (m) => textoMedida(m.vehiculos_distintivo_0)],
    ["Puntos de recarga con municipio validado", (m) => textoMedida(m.puntos_con_municipio_admitido)],
    ["Población (2025)", (m) => textoMedida(m.poblacion_total)],
    ["Perfil", etiqueta],
    ["Avisos", (m) => avisoMunicipal(m) || "—"],
  ]) {
    const fila = cuerpo.insertRow();
    const encabezado = document.createElement("th");
    encabezado.scope = "row";
    encabezado.textContent = titulo;
    fila.append(encabezado);
    for (const municipio of municipios) fila.insertCell().textContent = leer(municipio);
  }
  contenedor.append(tabla);
}

function municipiosDeComarcas(comarcas) {
  return datos.municipios.filter((municipio) => comarcas.includes(municipio.comarca));
}

function actualizarResumenComarcal(comarcas) {
  const resumen = obtener("resumen-comarca");
  resumen.hidden = !comarcas.length;
  obtener("ficha-panel").hidden = !seleccion && !resumen.hidden;
  if (resumen.hidden) return;
  const clave = JSON.stringify(comarcas);
  if (resumen.dataset.comarcas === clave) return;
  resumen.dataset.comarcas = clave;
  obtener("resumen-nombre").textContent = comarcas.length === 1 ? comarcas[0] : `${formato.format(comarcas.length)} comarcas seleccionadas`;

  const municipios = municipiosDeComarcas(comarcas);
  const puntosInformados = municipios.map((m) => m.puntos_con_municipio_admitido).filter((valor) => valor != null);
  const totalPuntos = puntosInformados.length ? puntosInformados.reduce((suma, valor) => suma + valor, 0) : null;
  mostrarMedida("resumen-municipios", municipios.length);
  mostrarMedida("resumen-puntos", totalPuntos);
  mostrarMedida("resumen-avisos", municipios.filter(avisoRecargaBreve).length);
  const cobertura = obtener("resumen-cobertura");
  cobertura.hidden = puntosInformados.length === municipios.length;
  cobertura.textContent = `Puntos de recarga informados en ${formato.format(puntosInformados.length)} de ${formato.format(municipios.length)} municipios.`;
  ordenarMunicipiosComarca();
}

function ordenarMunicipiosComarca() {
  const municipios = municipiosDeComarcas(valoresElegidos(comarca));
  const campo = obtener("orden-comarca").value;
  if (campo !== "nombre") municipios.sort((a, b) => (b[campo] ?? -1) - (a[campo] ?? -1));
  for (const [id, indicador] of [
    ["resumen-col-puntos", "puntos_con_municipio_admitido"],
    ["resumen-col-vehiculos", "vehiculos_distintivo_0"],
  ]) {
    const columna = obtener(id);
    if (indicador === campo) columna.setAttribute("aria-sort", "descending");
    else columna.removeAttribute("aria-sort");
  }
  const cuerpo = obtener("resumen-lista");
  cuerpo.replaceChildren();
  for (const municipio of municipios) {
    const fila = cuerpo.insertRow();
    const nombre = fila.insertCell();
    nombre.append(botonMunicipio(municipio));
    const aviso = avisoRecargaBreve(municipio);
    if (aviso) {
      const estado = document.createElement("small");
      estado.className = "estado-recarga";
      estado.textContent = aviso;
      nombre.append(estado);
    }
    fila.insertCell().textContent = textoMedida(municipio.puntos_con_municipio_admitido);
    fila.insertCell().textContent = textoMedida(municipio.vehiculos_distintivo_0);
  }
  cuerpo.closest(".tabla-scroll").scrollTop = 0;
}

function leerRevision() {
  try {
    const codigos = JSON.parse(localStorage.getItem(CLAVE_REVISION));
    return new Set(Array.isArray(codigos) ? codigos.filter((codigo) => municipiosPorCodigo.has(codigo)) : []);
  } catch {
    return paraRevisar;
  }
}

function actualizarAccionRevision() {
  const guardado = paraRevisar.has(seleccion?.codigo_municipio);
  obtener("guardar-revision").textContent = guardado ? "Quitar de la lista para revisar" : "Guardar para revisar";
}

function alternarRevision(municipio) {
  const codigo = municipio.codigo_municipio;
  const quitar = paraRevisar.has(codigo);
  if (quitar) paraRevisar.delete(codigo);
  else paraRevisar.add(codigo);
  let aviso = "";
  try {
    localStorage.setItem(CLAVE_REVISION, JSON.stringify([...paraRevisar]));
  } catch {
    aviso = " La lista se mantendrá durante esta visita.";
  }
  actualizarAccionRevision();
  renderizarRevision();
  const accion = quitar ? "Quitado de la lista para revisar" : "Guardado para revisar";
  obtener("anuncio-revision").textContent = `${municipio.nombre}. ${accion}.${aviso}`;
}

function municipiosParaRevisar() {
  return [...paraRevisar].map((codigo) => municipiosPorCodigo.get(codigo));
}

function renderizarRevision() {
  const panel = obtener("revision");
  const acceso = obtener("ir-revision");
  const total = paraRevisar.size;
  const recuento = formato.format(total);
  obtener("revision-recuento").textContent = recuento;
  acceso.setAttribute("aria-label", `Para revisar, ${recuento} ${total === 1 ? "municipio guardado" : "municipios guardados"}`);
  obtener("revision-vacia").hidden = total > 0;
  obtener("revision-tabla").hidden = total === 0;
  obtener("exportar-revision").hidden = total === 0;
  const cuerpo = obtener("revision-lista");
  cuerpo.replaceChildren();
  for (const municipio of municipiosParaRevisar()) {
    const fila = cuerpo.insertRow();
    fila.insertCell().append(botonMunicipio(municipio));
    fila.insertCell().textContent = textoMedida(municipio.vehiculos_distintivo_0);
    fila.insertCell().textContent = textoMedida(municipio.puntos_con_municipio_admitido);
    fila.insertCell().textContent = avisoMunicipal(municipio) || "—";
    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "enlace-boton";
    quitar.textContent = "Quitar";
    quitar.setAttribute("aria-label", `Quitar ${municipio.nombre} de la lista para revisar`);
    quitar.addEventListener("click", () => {
      alternarRevision(municipio);
      panel.focus();
    });
    fila.insertCell().append(quitar);
  }
}

function textoCsvRevision(municipios) {
  const filas = [[
    "Código INE", "Municipio", "Provincia", "Comarca", "Vehículos con Distintivo 0",
    "Puntos de recarga con municipio validado", "Población (2025)", "Perfil", "Avisos",
  ]];
  for (const municipio of municipios) {
    filas.push([
      municipio.codigo_municipio, municipio.nombre, datos.provincias[municipio.codigo_provincia], municipio.comarca,
      municipio.vehiculos_distintivo_0, municipio.puntos_con_municipio_admitido, municipio.poblacion_total,
      etiqueta(municipio), avisoMunicipal(municipio),
    ]);
  }
  const csv = filas.map((fila) => fila.map((valor) => `"${String(valor ?? "").replaceAll('"', '""')}"`).join(";")).join("\r\n");
  return `\uFEFF${csv}\r\n`;
}

function exportarRevision() {
  const csv = textoCsvRevision(municipiosParaRevisar());
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = "municipios-para-revisar.csv";
  enlace.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function marcarSugerencia(indice, desplazar = false) {
  lista.children[indiceActivo]?.setAttribute("aria-selected", "false");
  indiceActivo = indice;
  const opcion = lista.children[indice];
  if (opcion) {
    opcion.setAttribute("aria-selected", "true");
    busqueda.setAttribute("aria-activedescendant", opcion.id);
    if (desplazar) {
      const arriba = opcion.offsetTop;
      const abajo = arriba + opcion.offsetHeight;
      const vistaAbajo = sugerencias.scrollTop + sugerencias.clientHeight;
      if (arriba < sugerencias.scrollTop) sugerencias.scrollTop = arriba;
      if (abajo > vistaAbajo) sugerencias.scrollTop = abajo - sugerencias.clientHeight;
    }
  } else {
    busqueda.removeAttribute("aria-activedescendant");
  }
}

function renderizarSugerencias() {
  marcarSugerencia(-1);
  const fragmento = document.createDocumentFragment();
  for (const [indice, municipio] of visibles.entries()) {
    const fila = document.createElement("li");
    fila.id = `municipio-${municipio.codigo_municipio}`;
    fila.className = "municipio-lista";
    fila.dataset.indice = indice;
    fila.setAttribute("role", "option");
    fila.setAttribute("aria-selected", "false");
    const texto = document.createElement("span");
    const nombre = document.createElement("strong");
    nombre.textContent = municipio.nombre;
    const descripcion = document.createElement("small");
    descripcion.textContent = etiqueta(municipio);
    texto.append(nombre, descripcion);
    const aviso = avisoRecargaBreve(municipio);
    if (aviso) {
      const estado = document.createElement("small");
      estado.className = "estado-recarga";
      estado.textContent = aviso;
      texto.append(estado);
    }
    fila.append(punto(grupo(municipio)), texto);
    fragmento.append(fila);
  }
  lista.replaceChildren(fragmento);
  lista.hidden = visibles.length === 0;
  obtener("sugerencias-vacias").hidden = visibles.length > 0;
  sugerencias.scrollTop = 0;
}

function abrirSugerencias() {
  if (!sugerencias.hidden) return;
  renderizarSugerencias();
  sugerencias.hidden = false;
  busqueda.setAttribute("aria-expanded", "true");
}

function cerrarSugerencias() {
  if (sugerencias.hidden) return;
  marcarSugerencia(-1);
  sugerencias.hidden = true;
  busqueda.setAttribute("aria-expanded", "false");
}

function elegirSugerencia(indice) {
  seleccionar(visibles[indice]);
  cerrarSugerencias();
  mostrarFichaEnMovil();
}

function conectarBuscador() {
  busqueda.addEventListener("focus", abrirSugerencias);
  busqueda.addEventListener("click", abrirSugerencias);
  busqueda.addEventListener("input", () => {
    aplicarFiltros();
    abrirSugerencias();
  });
  busqueda.addEventListener("keydown", (evento) => {
    if (evento.isComposing) return;
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      evento.preventDefault();
      abrirSugerencias();
      if (visibles.length === 0) return;
      const ultimo = visibles.length - 1;
      const proximo = evento.key === "ArrowDown"
        ? Math.min(ultimo, indiceActivo + 1)
        : indiceActivo <= 0 ? ultimo : indiceActivo - 1;
      marcarSugerencia(proximo, true);
    } else if (evento.key === "Enter" && !sugerencias.hidden) {
      evento.preventDefault();
      if (indiceActivo >= 0 || visibles.length === 1) {
        elegirSugerencia(Math.max(0, indiceActivo));
      }
    } else if (evento.key === "Escape" && !sugerencias.hidden) {
      evento.preventDefault();
      cerrarSugerencias();
    } else if (evento.key === "Tab") {
      cerrarSugerencias();
    }
  });
  lista.addEventListener("mousedown", (evento) => {
    if (evento.target.closest("[role=option]")) evento.preventDefault();
  });
  lista.addEventListener("click", (evento) => {
    const opcion = evento.target.closest("[role=option]");
    if (opcion) elegirSugerencia(Number(opcion.dataset.indice));
  });
  const campoBusqueda = busqueda.closest(".campo-busqueda");
  for (const evento of ["pointerdown", "focusin"]) {
    document.addEventListener(evento, ({ target }) => {
      if (!campoBusqueda.contains(target)) cerrarSugerencias();
    });
  }
}

function mostrarFichaEnMovil() {
  if (pantallaEstrecha.matches) {
    const titulo = obtener("ficha-titulo");
    titulo.focus({ preventScroll: true });
    titulo.scrollIntoView({ block: "start" });
  }
}

function valoresElegidos(filtro) {
  return [...filtro.querySelectorAll("input:checked")].map((opcion) => opcion.value);
}

function marcarFiltro(filtro, ...valores) {
  for (const opcion of filtro.querySelectorAll("input")) opcion.checked = valores.includes(opcion.value);
}

function actualizarTextoFiltro(filtro) {
  const elegidas = filtro.querySelectorAll("input:checked");
  const texto = filtro.querySelector("summary span");
  if (!elegidas.length) texto.textContent = texto.dataset.todos;
  else if (elegidas.length === 1) texto.textContent = elegidas[0].parentElement.textContent;
  else texto.textContent = `${formato.format(elegidas.length)} opciones seleccionadas`;
}

function aplicarFiltros() {
  const estabaViendoLimitrofes = mostrarLimitrofes;
  mostrarLimitrofes = false;
  if (estabaViendoLimitrofes) actualizarLimitrofes();
  const consulta = normalizar(busqueda.value);
  const [comarcas, provincias, perfiles] = filtrosMultiples.map(valoresElegidos);
  visibles = datos.municipios.filter((municipio) =>
    (!consulta || municipio.indice.includes(consulta))
    && (!comarcas.length || comarcas.includes(municipio.comarca))
    && (!provincias.length || provincias.includes(municipio.codigo_provincia))
    && (!perfiles.length || perfiles.includes(grupo(municipio))));
  if (seleccion && !visibles.includes(seleccion)) seleccionar(null);
  actualizarResumenComarcal(comarcas);
  pintarMapa();
  if (estabaViendoLimitrofes) encuadrarTerritorio();
  filtrosMultiples.forEach(actualizarTextoFiltro);
  obtener("restablecer").disabled = !busqueda.value && !comarcas.length && !provincias.length && !perfiles.length;
  if (!sugerencias.hidden) renderizarSugerencias();
}

function municipiosEnMapa() {
  return mostrarLimitrofes ? [seleccion, ...municipiosLimitrofes()] : visibles;
}

function actualizarInstalaciones() {
  const panel = obtener("instalaciones-panel");
  const marcas = obtener("instalaciones-mapa");
  panel.hidden = !capaInstalaciones.checked;
  obtener("leyenda-instalaciones").hidden = panel.hidden;
  marcas.replaceChildren();
  if (panel.hidden) return;

  const municipios = seleccion && !mostrarLimitrofes ? [seleccion] : municipiosEnMapa();
  const delimitado = Boolean(valoresElegidos(comarca).length || mostrarLimitrofes || seleccion || municipios.length === 1);
  const codigos = new Set(delimitado ? municipios.map((municipio) => municipio.codigo_municipio) : []);
  const ubicaciones = new Map();
  const elegir = obtener("instalacion-elegida");
  const anterior = elegir.value;
  elegir.replaceChildren(new Option("Elige una instalación", ""));
  for (const [indice, instalacion] of datos.instalaciones.entries()) {
    if (!codigos.has(instalacion.recinto)) continue;
    const clave = instalacion.posicion.join(",");
    if (!ubicaciones.has(clave)) ubicaciones.set(clave, []);
    ubicaciones.get(clave).push(indice);
    const sufijo = instalacion.pendiente ? " · Asignación pendiente" : "";
    elegir.add(new Option(instalacion.nombre + sufijo, indice));
  }
  for (const indices of ubicaciones.values()) {
    const instalacion = datos.instalaciones[indices[0]];
    const marca = document.createElementNS(SVG, "circle");
    marca.setAttribute("cx", instalacion.posicion[0]);
    marca.setAttribute("cy", instalacion.posicion[1]);
    marca.classList.add("instalacion-mapa");
    marca.classList.toggle("pendiente", indices.some((indice) => datos.instalaciones[indice].pendiente));
    const titulo = document.createElementNS(SVG, "title");
    titulo.textContent = indices.length === 1 ? instalacion.nombre : `${indices.length} instalaciones en esta ubicación`;
    marca.append(titulo);
    marca.addEventListener("click", () => {
      if (evitarClick) return;
      elegir.value = indices.find((indice) => datos.instalaciones[indice].pendiente) ?? indices[0];
      mostrarInstalacion();
      if (pantallaEstrecha.matches) obtener("instalaciones-titulo").focus();
    });
    marcas.append(marca);
  }
  if ([...elegir.options].some((opcion) => opcion.value === anterior)) elegir.value = anterior;
  const total = elegir.options.length - 1;
  obtener("instalaciones-campo").hidden = !total;
  const ambito = seleccion && !mostrarLimitrofes ? seleccion.nombre : "el ámbito mostrado";
  const recuento = `${formato.format(total)} ${total === 1 ? "instalación" : "instalaciones"}`;
  obtener("instalaciones-recuento").textContent = delimitado
    ? `${recuento} en ${ambito}.`
    : "Selecciona al menos una comarca o un municipio para ver sus instalaciones.";
  mostrarInstalacion();
}

function mostrarInstalacion() {
  const elegir = obtener("instalacion-elegida");
  const detalle = obtener("instalacion-detalle");
  detalle.hidden = elegir.value === "";
  if (detalle.hidden) return;
  const instalacion = datos.instalaciones[Number(elegir.value)];
  obtener("instalacion-estado").textContent = instalacion.pendiente
    ? "Asignación municipal pendiente" : "Municipio validado";
  obtener("instalacion-estado").classList.toggle("estado-recarga", instalacion.pendiente);
  obtener("instalacion-cifras").textContent = `Puntos registrados: ${textoMedida(instalacion.puntos)} · Conectores: ${textoMedida(instalacion.conectores)}`;
  obtener("instalacion-ubicacion").hidden = !instalacion.coordenadas;
  if (instalacion.coordenadas) {
    const [latitud, longitud] = instalacion.coordenadas;
    obtener("instalacion-coordenadas").textContent = `Latitud: ${latitud} · Longitud: ${longitud}`;
    obtener("instalacion-maps").href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitud},${longitud}`)}`;
  }
  const coincidentes = [...elegir.options].filter((opcion) => opcion.value !== ""
    && datos.instalaciones[Number(opcion.value)].posicion.join(",") === instalacion.posicion.join(","));
  const aviso = obtener("instalacion-coincidencias");
  aviso.hidden = coincidentes.length <= 1;
  aviso.textContent = `${coincidentes.length} instalaciones comparten esta ubicación.`;
}

function elementoSvg(tipo, atributos, texto = "") {
  const elemento = document.createElementNS(SVG, tipo);
  for (const [atributo, valor] of Object.entries(atributos)) elemento.setAttribute(atributo, valor);
  if (texto) elemento.textContent = texto;
  return elemento;
}

function abrirPuntoDispersion(coincidencias, incluirEntorno) {
  const [{ municipio, vehiculos, puntos }] = coincidencias;
  if (coincidencias.length === 1) {
    enfocarFichaMunicipal(municipio, incluirEntorno);
    return;
  }
  const titulo = obtener("dispersion-coincidencias-titulo");
  const ambito = incluirEntorno ? " en su entorno" : "";
  titulo.textContent = `${coincidencias.length} municipios con ${textoMedida(vehiculos)} vehículos y ${textoMedida(puntos)} puntos${ambito}`;
  const listaMunicipios = obtener("dispersion-municipios");
  listaMunicipios.replaceChildren();
  for (const { municipio } of coincidencias) {
    const fila = document.createElement("li");
    fila.append(botonMunicipio(municipio, incluirEntorno));
    listaMunicipios.append(fila);
  }
  obtener("dispersion-coincidencias").hidden = false;
  titulo.focus();
}

function actualizarDispersion() {
  if (!datos || !obtener("dispersion").open) return;
  const dibujo = obtener("dispersion-grafico");
  const leyenda = obtener("dispersion-leyenda");
  const incluirEntorno = obtener("dispersion-ambito").value === "entorno";
  obtener("dispersion-entorno-nota").hidden = !incluirEntorno;
  const referencias = new Set(municipiosEnMapa());
  const recuentos = datos.municipios.map((municipio) => {
    const ambito = incluirEntorno ? [municipio, ...municipiosLimitrofes(municipio)] : [municipio];
    return {
      municipio,
      vehiculos: sumarMedida(ambito, INDICADORES_MAPA.vehiculos.campo),
      puntos: sumarMedida(ambito, INDICADORES_MAPA.puntos.campo),
    };
  });
  const conDatos = recuentos.filter(({ municipio, vehiculos, puntos }) => referencias.has(municipio)
    && vehiculos != null && puntos != null);
  const omitidos = referencias.size - conDatos.length;
  const unidad = conDatos.length === 1 ? "municipio" : "municipios";
  obtener("dispersion-recuento").textContent = conDatos.length
    ? `${formato.format(conDatos.length)} ${unidad} con ambos recuentos.${omitidos ? ` Sin ambos datos: ${formato.format(omitidos)}.` : ""}`
    : "Sin municipios con ambos recuentos para la selección actual.";
  obtener("dispersion-coincidencias").hidden = true;
  dibujo.replaceChildren();
  leyenda.replaceChildren();
  if (!conDatos.length) return;

  const izquierda = 79, derecha = 727, arriba = 22, abajo = 295;
  const maxVehiculos = Math.max(10000, ...recuentos.map(({ vehiculos }) => vehiculos ?? 0));
  const maxPuntos = Math.max(500, ...recuentos.map(({ puntos }) => puntos ?? 0));
  const x = (n) => izquierda + (derecha - izquierda) * Math.log1p(n) / Math.log1p(maxVehiculos);
  const y = (n) => abajo - (abajo - arriba) * Math.log1p(n) / Math.log1p(maxPuntos);
  const ejes = elementoSvg("g", { class: "dispersion-ejes", "aria-hidden": "true" });
  for (const valor of [0, 1, 5, 20, 100, 500, 2000, 10000, 20000, 50000].filter((n) => n <= maxVehiculos)) {
    const cx = x(valor);
    ejes.append(elementoSvg("line", { x1: cx, x2: cx, y1: arriba, y2: abajo }),
      elementoSvg("text", { x: cx, y: abajo + 22, "text-anchor": "middle" }, formato.format(valor)));
  }
  for (const valor of [0, 1, 5, 20, 100, 500, 1000, 2500].filter((n) => n <= maxPuntos)) {
    const cy = y(valor);
    ejes.append(elementoSvg("line", { y1: cy, y2: cy, x1: izquierda, x2: derecha }),
      elementoSvg("text", { x: izquierda - 9, y: cy + 4, "text-anchor": "end" }, formato.format(valor)));
  }
  ejes.append(elementoSvg("text", { x: (izquierda + derecha) / 2, y: 344, "text-anchor": "middle" }, "Vehículos con Distintivo 0"),
    elementoSvg("text", { transform: "translate(20 160) rotate(-90)", "text-anchor": "middle" }, "Puntos de recarga validados"));
  dibujo.append(ejes);

  const porValor = new Map();
  conDatos.sort((a, b) => a.vehiculos - b.vehiculos || a.puntos - b.puntos);
  for (const recuento of conDatos) {
    const clave = `${recuento.vehiculos},${recuento.puntos}`;
    if (!porValor.has(clave)) porValor.set(clave, []);
    porValor.get(clave).push(recuento);
  }
  const marcas = [];
  const perfilesPresentes = new Set();
  for (const coincidencias of porValor.values()) {
    const [{ municipio, vehiculos, puntos }] = coincidencias;
    const perfil = coincidencias.every((r) => grupo(r.municipio) === grupo(municipio)) ? grupo(municipio) : "mixto";
    perfilesPresentes.add(perfil);
    const nombre = coincidencias.length > 1 ? `${coincidencias.length} municipios` : municipio.nombre;
    const ambito = incluirEntorno ? " en su entorno" : "";
    const descripcion = `${nombre}, ${textoMedida(vehiculos)} vehículos con Distintivo 0 y ${textoMedida(puntos)} puntos validados${ambito}`;
    const marca = elementoSvg("circle", {
      cx: x(vehiculos), cy: y(puntos),
      r: coincidencias.length > 1 ? 5 : 4, class: "dispersion-punto", role: "button",
      tabindex: marcas.length ? -1 : 0, "data-perfil": perfil, "aria-label": descripcion,
    });
    marca.classList.toggle("seleccionado", coincidencias.some((r) => r.municipio === seleccion));
    marca.append(elementoSvg("title", {}, descripcion));
    marca.addEventListener("click", () => abrirPuntoDispersion(coincidencias, incluirEntorno));
    marcas.push(marca);
    dibujo.append(marca);
  }
  for (const [perfil, texto] of [...perfilesOrdenados, ["mixto", "Coinciden varios perfiles"]]) {
    if (!perfilesPresentes.has(perfil)) continue;
    const fila = document.createElement("li");
    fila.append(punto(perfil), document.createTextNode(texto));
    leyenda.append(fila);
  }
  dibujo.onkeydown = (evento) => {
    const indice = marcas.indexOf(evento.target);
    if (indice < 0) return;
    if (evento.key === "Enter" || evento.key === " ") {
      evento.preventDefault();
      evento.target.dispatchEvent(new Event("click"));
      return;
    }
    const avance = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[evento.key];
    if (!avance && evento.key !== "Home" && evento.key !== "End") return;
    evento.preventDefault();
    let siguiente = Math.max(0, Math.min(indice + avance, marcas.length - 1));
    if (evento.key === "Home") siguiente = 0;
    if (evento.key === "End") siguiente = marcas.length - 1;
    evento.target.setAttribute("tabindex", "-1");
    marcas[siguiente].setAttribute("tabindex", "0");
    marcas[siguiente].focus();
  };
}

function pintarMapa() {
  const codigos = new Set(visibles.map((municipio) => municipio.codigo_municipio));
  const vecinos = new Set(mostrarLimitrofes ? seleccion.limitrofes : []);
  for (const [codigo, recinto] of recintos) {
    const destacado = mostrarLimitrofes ? vecinos.has(codigo) || seleccion.codigo_municipio === codigo : codigos.has(codigo);
    recinto.classList.toggle("atenuado", !destacado);
    recinto.classList.toggle("limitrofe", vecinos.has(codigo));
  }
  tooltip.hidden = true;
  const tituloIndicador = INDICADORES_MAPA[modoMapa.value]?.nombre ?? "Perfiles municipales";
  const comarcas = valoresElegidos(comarca);
  const tituloComarcas = comarcas.length > 1 ? `${formato.format(comarcas.length)} comarcas` : comarcas[0];
  obtener("titulo-mapa").textContent = mostrarLimitrofes ? "Municipios colindantes" : tituloComarcas || tituloIndicador;
  const total = mostrarLimitrofes ? vecinos.size : visibles.length;
  const unidad = total === 1 ? "municipio" : "municipios";
  obtener("recuento").textContent = `${formato.format(total)} ${unidad}`;
  const mensaje = obtener("mapa-mensaje");
  mensaje.hidden = total > 0;
  mensaje.textContent = "Sin coincidencias. Prueba a cambiar la búsqueda o los filtros.";
  actualizarInstalaciones();
  actualizarDispersion();
}

function aplicarComarca() {
  aplicarFiltros();
  encuadrarTerritorio();
}

function cargarOpcionesFiltro(filtro, opciones) {
  const panel = filtro.querySelector("fieldset");
  for (const [valor, nombre] of opciones) {
    const etiqueta = document.createElement("label");
    const opcion = document.createElement("input");
    opcion.type = "checkbox";
    opcion.value = valor;
    etiqueta.append(opcion, document.createTextNode(nombre));
    panel.append(etiqueta);
  }
}

function conectarControles() {
  const provincias = Object.entries(datos.provincias).sort((a, b) => ordenar.compare(a[1], b[1]));
  const comarcas = [...new Set(datos.municipios.map((municipio) => municipio.comarca).filter(Boolean))].sort(ordenar.compare);
  perfilesOrdenados = ordenarPerfilesPorParque();
  cargarOpcionesFiltro(comarca, comarcas.map((nombre) => [nombre, nombre]));
  cargarOpcionesFiltro(provincia, provincias);
  cargarOpcionesFiltro(perfil, perfilesOrdenados);
  obtener("leyenda").closest("details").open = !pantallaEstrecha.matches;
  actualizarColoresMapa();
  for (const control of [busqueda, modoMapa]) control.disabled = false;
  modoMapa.addEventListener("change", () => {
    actualizarColoresMapa();
    pintarMapa();
  });
  capaInstalaciones.disabled = !datos.instalaciones?.length;
  if (datos.versiones?.captura_recarga) {
    const captura = new Date(`${datos.versiones.captura_recarga}T00:00:00Z`);
    const fecha = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" }).format(captura);
    obtener("instalaciones-captura").textContent = `Inventario del ${fecha}.`;
  }
  capaInstalaciones.addEventListener("change", () => {
    actualizarInstalaciones();
    if (seleccion && !valoresElegidos(comarca).length && !mostrarLimitrofes) encuadrarTerritorio();
  });
  obtener("instalacion-elegida").addEventListener("change", mostrarInstalacion);
  obtener("dispersion-ambito").addEventListener("change", actualizarDispersion);
  obtener("dispersion").addEventListener("toggle", actualizarDispersion);
  obtener("orden-comarca").addEventListener("change", ordenarMunicipiosComarca);
  obtener("guardar-revision").addEventListener("click", () => alternarRevision(seleccion));
  obtener("exportar-revision").addEventListener("click", exportarRevision);
  window.addEventListener("storage", (evento) => {
    if (evento.key === CLAVE_REVISION || evento.key === null) {
      paraRevisar = leerRevision();
      actualizarAccionRevision();
      renderizarRevision();
    }
  });
  formulario.addEventListener("submit", (evento) => evento.preventDefault());
  formulario.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape") return;
    const abierto = evento.target.closest(".filtro-multiple[open]");
    if (!abierto) return;
    abierto.open = false;
    abierto.querySelector("summary").focus();
  });
  for (const tipo of ["pointerdown", "focusin"]) {
    document.addEventListener(tipo, ({ target }) => {
      for (const filtro of filtrosMultiples) if (filtro.open && !filtro.contains(target)) filtro.open = false;
    });
  }
  conectarBuscador();
  comarca.addEventListener("change", aplicarComarca);
  provincia.addEventListener("change", aplicarFiltros);
  perfil.addEventListener("change", aplicarFiltros);
  formulario.addEventListener("reset", (evento) => {
    evento.preventDefault();
    busqueda.value = "";
    for (const filtro of filtrosMultiples) marcarFiltro(filtro);
    aplicarComarca();
    busqueda.focus();
    cerrarSugerencias();
  });
  obtener("filtrar-perfil").addEventListener("click", () => {
    if (!seleccion || seleccion.perfil === null) return;
    busqueda.value = "";
    marcarFiltro(comarca);
    marcarFiltro(provincia);
    marcarFiltro(perfil, seleccion.perfil);
    aplicarComarca();
    busqueda.focus();
    abrirSugerencias();
  });
  obtener("abrir-comarca").addEventListener("click", () => {
    marcarFiltro(comarca, seleccion.comarca);
    marcarFiltro(perfil);
    busqueda.value = "";
    aplicarComarca();
    comarca.querySelector("summary").focus();
  });
  obtener("ver-limitrofes").addEventListener("click", () => {
    mostrarLimitrofes = !mostrarLimitrofes;
    actualizarLimitrofes();
    pintarMapa();
    encuadrarTerritorio();
  });
  obtener("comparar-municipio").addEventListener("click", () => alternarComparacion(seleccion));
  obtener("cerrar-ficha").addEventListener("click", () => {
    const estabaViendoLimitrofes = mostrarLimitrofes;
    seleccionar(null);
    if (estabaViendoLimitrofes) encuadrarTerritorio();
    busqueda.focus();
    cerrarSugerencias();
  });
  obtener("acercar").addEventListener("click", () => zoom(0.67));
  obtener("alejar").addEventListener("click", () => zoom(1 / 0.67));
  obtener("centrar").disabled = false;
  obtener("centrar").addEventListener("click", () => establecerVista(vistaRegional));

  mapa.addEventListener("pointerdown", (evento) => {
    if (!evento.isPrimary || evento.button !== 0) return;
    evitarClick = false;
    arrastre = { id: evento.pointerId, x: evento.clientX, y: evento.clientY, origen: vista, movido: false };
  });
  mapa.addEventListener("pointermove", (evento) => {
    if (arrastre?.id !== evento.pointerId) return;
    const dx = evento.clientX - arrastre.x;
    const dy = evento.clientY - arrastre.y;
    if (!arrastre.movido && Math.hypot(dx, dy) < 5) return;
    if (!arrastre.movido) {
      mapa.setPointerCapture(evento.pointerId);
      arrastre.movido = true;
      mapa.classList.add("arrastrando");
    }
    const escala = vista.ancho / mapa.clientWidth;
    establecerVista({ ...arrastre.origen, x: arrastre.origen.x - dx * escala, y: arrastre.origen.y - dy * escala });
  });
  function terminarArrastre(evento) {
    if (arrastre?.id !== evento.pointerId) return;
    evitarClick = arrastre.movido;
    arrastre = null;
    mapa.classList.remove("arrastrando");
  }
  window.addEventListener("pointerup", terminarArrastre);
  window.addEventListener("pointercancel", terminarArrastre);
}

function mostrarErrorDeCarga(estado, detalle) {
  obtener("recuento").textContent = estado;
  const mensaje = obtener("mapa-mensaje");
  mensaje.textContent = detalle;
  mensaje.hidden = false;
}

async function iniciar() {
  try {
    const respuesta = await fetch("datos/municipios.json?v=6");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    datos = await respuesta.json();
    for (const municipio of datos.municipios) {
      municipio.nombre = nombreMunicipio(municipio.nombre_municipio);
      municipio.indice = normalizar(`${municipio.nombre_municipio} ${municipio.nombre} ${municipio.codigo_municipio}`);
      municipiosPorCodigo.set(municipio.codigo_municipio, municipio);
    }
    datos.municipios.sort((a, b) => ordenar.compare(a.nombre, b.nombre));
    paraRevisar = leerRevision();
    renderizarRevision();
    construirMapa();
    conectarControles();
    aplicarFiltros();
  } catch (error) {
    console.error(error);
    mostrarErrorDeCarga(
      "Datos no disponibles",
      "No se han podido cargar los municipios. Genera los datos del visor y vuelve a cargar la página.",
    );
  }
}

function conectarNavegacion() {
  const enlaces = document.querySelectorAll(".acciones-visor a");
  const dispersion = obtener("dispersion");

  function marcarSeccion() {
    const destino = window.location.hash;
    if (destino === "#dispersion") dispersion.open = true;
    for (const enlace of enlaces) {
      if (enlace.hash === destino) enlace.setAttribute("aria-current", "location");
      else enlace.removeAttribute("aria-current");
    }
  }

  obtener("ir-analisis").addEventListener("click", () => { dispersion.open = true; });
  window.addEventListener("hashchange", marcarSeccion);
  marcarSeccion();
}

if (sugerencias && filtrosMultiples.every((filtro) => filtro?.matches(".filtro-multiple"))
    && modoMapa && capaInstalaciones && obtener("tema") && obtener("ir-analisis")) {
  conectarNavegacion();
  iniciar();
} else {
  mostrarErrorDeCarga(
    "Versión de la página desactualizada",
    "Pulsa Ctrl+F5 para cargar juntos la página y sus archivos.",
  );
}
