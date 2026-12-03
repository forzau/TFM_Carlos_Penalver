"use strict";

(function conectarTema() {
  const control = document.getElementById("tema");
  const clave = "recarga-cv:tema";

  function mostrarTema(tema) {
    document.documentElement.dataset.tema = tema;
    control?.setAttribute("aria-pressed", String(tema === "oscuro"));
  }

  try {
    mostrarTema(localStorage.getItem(clave) === "oscuro" ? "oscuro" : "claro");
  } catch {
    mostrarTema("claro");
  }

  control?.addEventListener("click", () => {
    const tema = document.documentElement.dataset.tema === "oscuro" ? "claro" : "oscuro";
    mostrarTema(tema);
    try {
      localStorage.setItem(clave, tema);
    } catch {
      // La elección sigue activa durante la visita si no hay almacenamiento.
    }
  });
})();
