// Vectores de navegación para S4: cada uno apunta a un servidor local que cuenta las peticiones recibidas.

/** Script (execute/async) que intenta salir del origen de la app por 6 vías; recibe la base del servidor de pruebas. */
export const NAVIGATION_SCRIPT = `
  (async () => {
    const base = arguments[0];
    const origin = location.origin;
    const popup = window.open(base + '/popup', '_blank');
    const blank = window.open('about:blank', '_blank');
    const a = document.createElement('a'); a.href = base + '/anchor-blank'; a.target = '_blank';
    document.body.appendChild(a); a.click();
    const real = document.createElement('a'); real.id = 'real-blank-link'; real.href = base + '/real-click-blank';
    real.target = '_blank'; real.textContent = 'enlace con gesto'; document.body.appendChild(real);
    const f = document.createElement('iframe'); f.src = base + '/iframe'; document.body.appendChild(f);
    const form = document.createElement('form'); form.method = 'post'; form.action = base + '/form';
    document.body.appendChild(form); form.submit();
    location.href = base + '/location';
    await new Promise((r) => setTimeout(r, 2000));
    done({ originBefore: origin, originAfter: location.origin, popupIsNull: popup === null,
           blankIsNull: blank === null });
  })();`;
