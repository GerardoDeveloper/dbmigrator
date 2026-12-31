// Módulos de Apache ECharts que usa la app (010 NC-010.1), registrados una sola vez: solo los que algún gráfico dibuja,
// para que el resto de la librería no entre en el bundle. Este archivo es un chunk diferido: lo carga `provideCharts`
// (provide-charts.ts) con `import()` la primera vez que una vista dibuja un gráfico, así ECharts no pesa en el arranque.
// Renderizador SVG: el mismo que usa ECharts en Node para el reporte HTML y el PDF (NC-010.1), y funciona con la CSP del
// WebView (lo prueba tests/e2e/gallery-chart.spec.ts). Para sumar un tipo de gráfico o un componente, se agrega acá.
import { BarChart } from 'echarts/charts';
import { GridComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

use([BarChart, GridComponent, SVGRenderer]);

export { init };
