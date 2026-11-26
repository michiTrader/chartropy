# Compatibilidad con TradeTropy

Inventario obtenido el 26 de noviembre de 2026 del módulo público `tradetropy.ta`. Contiene 95 clases exportadas que heredan de `Indicator`. Los dibujos, los controles y el footprint se prueban además como capacidades del gráfico.

## Funciones que debe cubrir el banco

| Capacidad | Estado y criterio de aceptación |
| --- | --- |
| Velas, barras OHLC y línea de cierres | Disponibles en el banco. Comprobar precio, tiempo, zoom, márgenes, navegación suave o por vela y eventos al avanzar o retroceder. |
| Series, histogramas y paneles | V2 admite línea, escalón, dispersión, histograma y área. El ejemplo Patrimonio muestra dos paneles sincronizados sin velas. |
| Dibujos y etiquetas | V2 admite segmentos, zonas rectangulares, puntos, flechas y etiquetas por tiempo y precio. El banco permite crear y quitar zonas. Verificada la aparición al llegar a `availableAt` y el retroceso. La edición mediante tiradores de las figuras importadas queda pendiente. |
| Tablas, botones y ventanas | V2 admite controles encima del gráfico, acoplados debajo y en ventanas móviles. El banco incluye una tabla de estado y un botón de navegación. |
| Marcos superiores y `superimpose` | Disponible en el banco. Prueba de agregación causal con huecos. La vela superior abierta se forma con las subvelas disponibles. |
| Heatmap | Exportado desde `Heatmap.draw()` de TradeTropy con un libro sintético reproducible. Probado el render de 5.372 objetos de liquidez y niveles en la grabación completa. Pendiente compararlo con el gráfico original bajo actualización L2 real. |
| Footprint y perfiles de volumen | Exportados desde los cálculos de TradeTropy. ChartTropy dibuja bid/ask y sus etiquetas según zoom, marca POC/VAH/VAL y muestra volumen y delta en el hover. Pendiente comparar el comportamiento con un feed real. |
| Grabaciones | V1 disponible. V2 añade series, controles y paneles con tiempo de disponibilidad. El banco muestra histórico y replay de las mismas grabaciones. |

## Reproducir las pruebas

Desde la raíz de ChartTropy, con TradeTropy y NumPy instalados en el Python que ejecuta la comprobación:

```sh
python tools/export-tradetropy.py
node tools/check-tradetropy.mjs
```

El exportador crea una grabación por caso y un `manifest.json` en `dist/tradetropy`. Abre el JSON desde el banco. En **Histórico** puedes ver todas las capas exportadas por cálculo de lote. El exportador marca esa salida con la hora del último dato del lote, para evitar atribuir a una vela una figura calculada con observaciones posteriores. Las grabaciones incrementales que entrega un productor pueden usar un `availableAt` por observación.

Resultado con el TradeTropy disponible en la máquina el 26 de noviembre de 2026: **92 de 95 indicadores y un caso de footprint** pasaron la carga y el render. Los 93 casos se abrieron también en Brave con 390 px y toque emulado. **DEMA, TEMA y MassIndex** devolvieron series sin valores finitos con parámetros habituales. Se reprodujo con 540 velas sintéticas y con las primeras 540 velas del conjunto BTC/USD incluido en TradeTropy. Hace falta una salida válida de TradeTropy para comprobar su representación. La comparación visual píxel a píxel entre los dos motores, las pruebas con un feed real y la comprobación en equipos Android e iOS reales siguen pendientes.

## Inventario por familia

Cada indicador debe tener un caso reproducible con su configuración gráfica. Una familia se completa cuando sus casos implementados se comparan con los datos y la salida de TradeTropy, en histórico y replay, y con actualizaciones en vivo si el indicador las admite.

| Familia | Indicadores |
| --- | --- |
| Tendencia · 10 | SMA, EMA, MACD, WMA, DEMA, TEMA, KAMA, HMA, FRAMA, VIDYA |
| Momentum · 39 | RSI, WilliamsR, CCI, MFI, Stochastic, KeltnerChannels, DonchianChannels, OBV, VWAP, ADX, ParabolicSAR, Supertrend, Ichimoku, ROC, PO, PPO, StochasticRSI, UltimateOscillator, CMO, TSI, TRIX, AwesomeOscillator, BOP, DPO, MassIndex, ChaikinAD, ChaikinOsc, ForceIndex, EMV, VWMA, Aroon, Vortex, SchaffTrendCycle, Momentum, OsMA, BullsPower, BearsPower, DeMarker, RVI |
| Volatilidad · 4 | ATR, BollingerBands, StdDev, Envelopes |
| Bill Williams · 5 | Alligator, GatorOscillator, AcceleratorOscillator, Fractals, MarketFacilitationIndex |
| Perfiles de volumen · 3 | VolumeProfile, RollingVolumeProfile, TickVolumeProfile |
| Estructura · 9 | PivotHighLow, ConfirmedPivot, ConfirmedPivotSeries, ZigZag, SwingHL, EqualHL, NBS, HHLL, MarketStructure |
| Anotaciones · 7 | FairValueGap, MarketSessions, SessionLevels, KillZones, OrderBlock, PivotPoints, CandlePatterns |
| Objetos manuales · 3 | ManualMarks, ManualBoxes, ManualLabels |
| Flujo de órdenes · 10 | LargeTrades, DeepTrades, COT, CVD, DeltaBars, VolumeInfo, DeepReload, DeepWall, StopRun, Heatmap |
| Bloques SMC · 5 | SmcOrderBlock, SmcBreakerBlock, SmcPropulsionBlock, SmcRejectionBlock, SmcVacuumBlock |

La aceptación antes de integrar incluye cargar y volver a abrir cada grabación, confirmar que al retroceder solo se ven datos disponibles en esa vela y verificar escritorio y móvil con los casos densos. Los cálculos de los indicadores se obtienen de TradeTropy. ChartTropy debe conservar sus tiempos y datos al representarlos.
