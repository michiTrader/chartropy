# ChartTropy

Motor de gráficos financieros para navegador, con Canvas 2D. El banco de pruebas usa la misma vista para el histórico, el replay y la reproducción de un flujo simulado. Incluye navegación suave o por velas, zoom táctil y eventos asociados a cada vela.

## Abrir el banco

Desde la raíz de ChartTropy, genera el catálogo con TradeTropy y NumPy instalados. El segundo comando empaqueta el catálogo y el motor para abrirlos también sin conexión.

```powershell
python tools/export-tradetropy.py
python tools/export-demo.py
```

Abre `dist/ChartTropy.html` en el navegador. Incluye el motor, los estilos y un ejemplo sintético de 12.000 velas. **Abrir grabación** acepta un archivo JSON con el formato descrito abajo. La grabación se lee en el navegador.

**Vista** alterna entre velas, barras OHLC y línea de cierres. **Configuración**, junto a UTC al pie del gráfico, ajusta los cuatro márgenes en píxeles CSS. El margen derecho predeterminado de 40 px aparece al llegar a la última vela disponible. Se reduce proporcionalmente si la pantalla es estrecha. Usa `rightMarginMode: 'always'` al crear `CandleChart` o `chart.setRightMarginMode('always')` para mantener un margen fijo. Modifica el tamaño con `chart.setMargins({right: 56})`.

El resumen plegable muestra el símbolo, la temporalidad y los valores O, H, L y C de la vela inspeccionada. **A** recupera la escala automática y **L** activa la escala logarítmica cuando el rango del gráfico es positivo. Con la cruz o el punto, el arrastre táctil mueve el cursor desde su última posición y la pinza controla el zoom. Selecciona **Mano** para desplazar el gráfico. En **Configuración → Apariencia y cursor** puedes cambiar el gesto, la sensibilidad, la separación inicial, los ejes de movimiento y el espacio del eje de precios.

**Ejemplo** permite explorar el libro L2, un footprint con volumen por precio y dos escenarios de carga. En la vista de footprint, cada vela muestra ventas a la izquierda y compras a la derecha. Toca la vela para ver todos los niveles y el delta en la tabla. La rueda amplía alrededor del cursor y el gesto de pinza cambia el zoom.

**Ajustar** abre el estilo y las entradas disponibles de una capa. Un doble clic o doble toque sobre la vela abre la paleta del gráfico. La hoja **Dibujos** reúne herramientas por familia, buscador, favoritos y gestión local. En móvil, arrastra la cruz para apuntar y toca para confirmar cada ancla. El doble toque cierra una ruta o polilínea. También puedes usar **Terminar** o Enter. Las herramientas de tendencia, horizontales y guías incluyen submenús. **ZigZag manual** une los vértices que marques. Los dibujos quedan seleccionados con sus puntos editables. Toca fuera para salir o vuelve a abrir los puntos desde **Ajustar**. La barra contextual permite editar estilo, coordenadas y visibilidad por temporalidad. Los dibujos y plantillas se guardan en el navegador por grabación. La barra puede ir acoplada, arriba o flotante. Arrástrala por el asa y desliza horizontalmente para ver el resto de herramientas.

Arrastra la escala inferior para cambiar el ancho temporal o la escala derecha para cambiar el rango vertical de cada panel. Haz doble clic en el eje o usa **Restablecer escalas**. Los botones de la barra de herramientas muestran su atajo al pasar el cursor. Con **M** alternas el imán entre apagado, por cercanía y ajuste a OHLC. **P** abre la pizarra libre. Se puede dibujar una figura con dos puntos o arrastrando. Las ventanas flotantes se mueven desde su cabecera y se redimensionan desde la esquina.

El archivo autónomo incluye períodos editables para SMA, EMA, RSI, DEMA, TEMA y Mass Index, además de variantes precalculadas para estudios del catálogo. Para recalcular otras entradas sobre el mismo mercado sintético con el Python de TradeTropy, ejecuta `python tools/workbench.py --port 0` desde la raíz y abre la dirección local que imprime. Las grabaciones importadas conservan los valores enviados por su productor.

El VWAP anclado usa el precio típico ponderado por el volumen de las velas. Los perfiles usan niveles de footprint si cubren el intervalo completo. Con volumen OHLCV, se reparte el volumen de cada vela sobre su rango y se muestra la etiqueta **≈ OHLCV**.

## Grabación v1

```json
{
  "version": 1,
  "symbol": "EUR/USD",
  "timeframe": "M1",
  "priceDigits": 5,
  "candles": [{"time": 1794902400000, "open": 1.08450, "high": 1.08493, "low": 1.08430, "close": 1.08471}],
  "events": [{"time": 1794902400000, "kind": "signal", "price": 1.08471, "label": "Señal", "detail": "Cierre sobre la media."}]
}
```

Cada `time` es la apertura de una vela en milisegundos UTC. Las velas vienen ordenadas por tiempo y tienen identificadores únicos. Un evento se ancla a una vela y puede ser `signal`, `entry`, `stop`, `target`, `exit` o `cancel`. El replay presenta los eventos hasta la vela seleccionada. Los niveles activos representan una operación por grabación en este prototipo.

Puedes añadir `indicatorReadouts` con el formato `[{"name":"SMA 20","values":[{"time":1794902400000,"value":1.08471}]}]`. Cada punto se asocia a una vela exacta y la lista viene en orden ascendente. Estos valores alimentan la etiqueta y el resumen. Las series visuales de indicadores se desarrollan por separado.

`src/candle-chart.mjs` contiene el renderizador y la navegación. `src/recording.mjs` valida el contrato y construye los índices de vela y eventos. Los controles y los datos de ejemplo viven en `demo/`.

Ejecuta `node --test` desde la raíz para comprobar el orden de las velas, el avance de los eventos y los niveles activos.

## Contrato e integración

La [grabación V2](docs/recording-v2.md) incorpora capas, paneles, controles y un protocolo de actualización en vivo con recuperación de secuencia. El banco permanece disponible como HTML autónomo.

Consulta el [inventario y las pruebas de compatibilidad con TradeTropy](docs/compatibilidad-tradetropy.md).
