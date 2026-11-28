# Grabación V2 y flujo en vivo

Importa `CandleChart`, `readRecording`, `LiveRecording` y `connectLive` desde `src/chartropy.mjs`. Carga un objeto con `readRecording` y pásalo al motor con `chart.setRecording(recording, count)`. `count` incluye las observaciones disponibles para el replay. `chart.setCount(count)` permite avanzar o retroceder. `setLayerVisible`, `setStyle`, `setNavigation`, `setMargins`, `setRightMarginMode` y `setSuperimpose` controlan el dibujo.

La V2 conserva `symbol`, `timeframe`, `priceDigits`, `events` e `indicatorReadouts` de V1. Elige `candles` para OHLC o `timeline` para series sin velas. Todos los tiempos se expresan como milisegundos UTC y se alinean a puntos de la grabación. Cada objeto tiene `time` para el anclaje y un `availableAt` opcional para el instante en que apareció. Por ejemplo, un pivote se dibuja sobre su vela original cuando queda confirmado en una vela posterior.

```json
{
  "version": 2,
  "symbol": "Patrimonio",
  "timeframe": "M1",
  "priceDigits": 2,
  "timeline": [1767000000000, 1767000060000],
  "events": [],
  "panels": [{"id":"risk","name":"Drawdown (%)"}],
  "layers": [
    {"id":"equity","name":"Patrimonio","kind":"line","items":[
      {"time":1767000000000,"value":100}, {"time":1767000060000,"value":98}
    ]},
    {"id":"dd","name":"Drawdown","panel":"risk","kind":"area","items":[
      {"time":1767000000000,"value":0}, {"time":1767000060000,"value":-2}
    ]}
  ]
}
```

| Tipo de capa | Campos del objeto además de `time` y `availableAt` |
| --- | --- |
| `line`, `step`, `scatter`, `histogram`, `area`, `arrow` | `value` |
| `segment`, `rect`, `heatmap`, `arrowline` | `value`, `to`, `toValue`. Los campos opcionales `xOffset` y `endOffset` desplazan el extremo en fracciones de una barra. Una celda L2 puede incluir `volume` y `side`. |
| `figure` | `tool`, `vertices`, `to`, `value` y `toValue`. Cada vértice indica `time`, `value` y un `xOffset` opcional. `text` puede guardar el contenido de una anotación. |
| `vertical` | `value` ancla el punto de edición. La línea recorre su panel a la hora indicada. |
| `label` | `value`, `text`, `verticalAnchor` opcional con valor `bottom`. Con `backgroundColor` hexadecimal se dibuja una etiqueta redondeada. En ese caso `verticalAnchor` también admite `barHigh` y `barLow`, y `yOffsetPx` indica la separación desde la mecha. |
| `footprint` | `tickSize`, `levels` con `price`, `bid`, `ask`. Puede incluir `poc`, `vah`, `val`. |
| `table` | `rows` como lista de filas de texto. |
| `button` | `text` y `action`. El consumidor decide cómo manejar la acción. |

`main` es el panel principal. Las capas aceptan `color` hexadecimal de seis cifras, `opacity`, `baseline`, `autoscale` y `placement` (`overlay`, `below` o `floating`). La capa puede mostrar estados sucesivos de una tabla o botón conforme se mueve el reloj. Los ejemplos HTML procesan el texto de la grabación como texto del DOM.

Las capas pueden compartir `group` y `groupName` para exponer un solo indicador en el menú. Un segmento de referencia puede declarar `referenceValue` para que su nivel y estilo sean editables dentro de ese indicador.

Un pivote confirmado puede declarar `pivot: true`. Sus puntos guardan la vela del extremo en `time` y la vela de confirmación en `availableAt`. Para un tramo ZigZag, `time` y `to` identifican los extremos y `confirmedFrom` y `availableAt` las dos confirmaciones. El tramo aparece al confirmarse el segundo pivote. ChartTropy usa por defecto la ubicación de confirmación. La vista del extremo cambia la posición del dibujo después de confirmarse, conservando la disponibilidad original y los mismos datos de entrada.

Los segmentos aceptan `extend: 'forward' | 'backward' | 'both'` para extender sus extremos hasta el borde visible. Sin ese campo, el segmento termina en sus anclas. `cross: true` añade una vertical por el ancla inicial. Una polilínea manual se representa mediante varios segmentos de la misma capa.

El motor expone `chart.setCursor({mode, touch, movement, speed, lift, snap})` y `chart.setPriceAxis({width, gap})`. `width: 0` usa el ancho calculado a partir de las etiquetas. `gap` añade espacio exterior al eje, separado de los márgenes internos del gráfico. Ambos objetos también se pueden pasar como `cursor` y `priceAxis` al constructor.

Para una figura local, `drawingFigure(tool, anchors, availableAt, text)` devuelve sus datos de capa. Usa `drawingCatalog` para descubrir las herramientas y sus anclas. `visibility` admite rangos por unidad de temporalidad. `setTimelineMarkers` recibe marcadores con `time` y `label`, y el motor llama a `onTimelineMarker` al tocarlos. La aplicación que integra el gráfico suministra su contenido.

## Flujos

`LiveRecording.apply(packet)` empieza con `{"type":"snapshot","sequence":1,"recording":{…}}`. Sigue con `{"type":"delta","sequence":2,"candles":[…]}`. Un delta puede reemplazar la última vela, añadir otras o hacer las dos cosas. Campos opcionales `events`, `layers` e `indicatorReadouts` reemplazan la colección correspondiente. Los mensajes duplicados se ignoran. Si falta una secuencia, el cliente espera una instantánea.

`connectLive(url, {onRecording, onStatus})` usa SSE. El servidor envía una instantánea completa al abrir cada conexión y luego los deltas. Ante una desconexión o un hueco, el cliente se reconecta para recibir una instantánea nueva. El ejemplo **Vivo simulado** prueba cambios de vela y pérdida de secuencia mediante paquetes locales reproducibles. El proveedor controla autenticación, retención y frecuencia. El cliente vuelve a validar el búfer recibido en cada paquete. Para un feed de alta frecuencia, queda pendiente medir y ajustar el tamaño de ventana y el rendimiento de esa validación.
