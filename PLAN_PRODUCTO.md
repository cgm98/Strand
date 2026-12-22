# Strand · Plan de producto para los próximos 90 días

**Propuesta del 22 de diciembre de 2026.** La revisión cubre el código y la documentación del espacio de trabajo, incluidos los bloques en desarrollo. La comparación se basa en documentación oficial. No se realizaron pruebas comparativas de velocidad ni entrevistas a usuarios.

## Estado de la implementación

Se implementaron consultas insertables, edición de estado, tareas y progreso vinculados, resúmenes por relación y referencias de lectura. La [guía de uso](./BIBLIOTECA.md#consultar-otras-notas-desde-el-editor) describe los controles disponibles. El calendario que sigue es la propuesta de planificación original.

| Comprobación | Resultado de desarrollo |
|---|---|
| Filtros de biblioteca | 24 combinaciones comparadas con la misma colección, sin fijaciones ni notas protegidas |
| Casillas | 100 alternancias en frontend y 100 escrituras en SQLite temporal con rechazo de versiones obsoletas. Falta repetir el recorrido completo en escritorio |
| Rendimiento | P95 de 9,55 ms para 50 filtros con 5 000 notas sintéticas en Bun. Excluye arranque, indexación, IPC y renderizado |
| Referencias | Prueba de lectura, copia independiente y retirada del origen con Vue en DOM simulado. Prueba de ida y vuelta ZIP en Rust |
| Validación pendiente | Entrevistas, tiempos de uso real, revisión visual en escritorio, accesibilidad y cambios concurrentes entre instancias |

Para repetir la medición ejecuta `bun --preload ./src/test/setup.ts scripts/benchmark-queries.ts` desde la raíz. Los controles de consulta guardan el orden y el valor exacto en `filter.sort` y `filter.value`.

## Decisión de producto

Priorizar a quien lleva proyectos personales o técnicos entre notas, reuniones y tareas. La hipótesis es que pierde tiempo copiando estados entre listas, tableros y resúmenes. La primera entrega debe permitirle abrir una nota de proyecto, ver las tareas relacionadas, completar una y comprobar el avance sin actualizar un segundo registro.

La ventaja que se busca es poder hacer ese recorrido sin conexión, conservar las fuentes en Markdown y explicar de dónde sale cada cifra. Se medirá el recorrido completo antes de ampliar el catálogo de bloques.

## Qué aprender de otras apps

Las tres primeras referencias corresponden a grandes plataformas. Las dos últimas son competidores especializados que permiten comparar el modelo de datos. Cada fila compara una operación concreta. Las funciones de la última columna son propuestas.

| Referencia y comportamiento documentado | Situación en Strand | Decisión y límite inicial |
|---|---|---|
| [Microsoft Loop](https://support.microsoft.com/en-us/loop/get-to-know-loop-components) mantiene el mismo componente sincronizado en distintos lugares de Microsoft 365. | Los bloques visuales guardan su configuración en la nota. Copiar el YAML crea contenido independiente. | Ofrecer «Insertar referencia» y «Duplicar». Empezar por referencias de lectura dentro del mismo espacio, con enlace al original. Posponer la edición simultánea. |
| [Google Docs y Tasks](https://support.google.com/tasks/answer/12048749?hl=en) vinculan tareas asignadas en documentos con la lista de Tasks en cuentas de trabajo o educativas. | Mis tareas reúne casillas Markdown y permite programar repeticiones. El Kanban integrado guarda tarjetas propias. | Permitir un tablero que lea esas mismas casillas. Conservar el modo de tarjetas independientes. Diferir responsables, cuentas y notificaciones externas. |
| [Apple Notes para Mac](https://support.apple.com/en-mide/guide/notes/apd558a85438/mac) organiza notas automáticamente mediante filtros y etiquetas en carpetas inteligentes. | La biblioteca ya guarda vistas con filtros en el perfil local. | Añadir «Insertar esta vista en una nota». Guardar los criterios en el documento y mostrar los filtros activos. Evitar otra jerarquía de carpetas. |
| [Notion](https://www.notion.com/help/relations-and-rollups) relaciona registros y resume propiedades de los registros vinculados. | Strand usa propiedades `rel.nombre` con identificadores. El panel agrega propiedades de notas. | Ofrecer totales sobre relaciones directas, con detalle de los registros incluidos. Limitar la primera versión a un salto. |
| [Obsidian Bases](https://obsidian.md/help/bases) permite ver, ordenar, filtrar y editar propiedades de archivos desde vistas de base de datos. | La biblioteca ofrece lista, galería, tabla, tablero y calendario. Para cambiar de grupo se edita la propiedad en la nota. | Reutilizar los filtros de biblioteca y habilitar primero la edición de un campo controlado, como `estado`. Comprobar que el resto del archivo se conserva intacto. |

### Dónde invertir primero

| Iniciativa | Beneficio esperado | Esfuerzo relativo | Riesgo principal | Orden |
|---|---|---|---|---|
| Vista de biblioteca dentro de una nota | Evita reconstruir filtros y localizar notas a mano | Medio | Dos motores con resultados distintos | 1 |
| Tareas comunes y progreso derivado | Elimina la doble actualización diaria | Alto | Escribir en la tarea equivocada | 2 |
| Indicadores de notas relacionadas | Hace verificable el resumen del proyecto | Medio | Contar duplicados o ausencias como cero | 3 |
| Referencias a bloques | Reutiliza decisiones y comparaciones | Alto | Identidad tras copiar, importar o borrar | 4 |
| Edición de propiedades desde tabla | Acelera cambios por lote | Alto | Pérdida de YAML y conflictos | 5 |
| Colaboración en vivo y sincronización entre dispositivos | Amplía el uso en equipos | Muy alto | Identidad, permisos, conflictos y operación de servicios | Investigar por separado |

El orden favorece el uso frecuente y la reutilización de código. El esfuerzo es una estimación técnica inicial. Si las entrevistas revelan que el problema dominante es recuperar información, adelantar la mejora de filtros y búsqueda y reevaluar las referencias.

## Recorrido que debe demostrar la primera versión

1. Crear «Lanzamiento» con la plantilla Proyecto y vincular dos reuniones mediante `rel.proyecto`.
2. Añadir tres casillas Markdown en las reuniones, una ya completada. Guardar una vista de esas notas e insertarla en el proyecto.
3. Elegir «Mostrar tareas» y activar «Resumen de avance». Deben aparecer tres tareas, una completada y un avance de 33 %.
4. Completar otra desde el tablero. La reunión original y Mis tareas deben reflejar el cambio. El indicador debe mostrar 2 de 3 y 67 %.
5. Abrir el origen desde el indicador. Deshacer la operación y comprobar que vuelve a 1 de 3. Reiniciar sin red y verificar el resultado.
6. Mover una reunión a la papelera o protegerla. El resumen debe excluir su contenido, sin conservar texto en la vista derivada. Restaurarla debe recalcular los resultados.

## Calendario propuesto

Supuesto de capacidad de una persona a tiempo completo con acceso semanal a usuarios de prueba. Los plazos incluyen pruebas y correcciones. La fecha de inicio queda abierta. Si falta capacidad, recortar primero las referencias y la edición de propiedades.

### Semanas 1 y 2 · Medir y definir el contrato

- Observar a cinco personas al preparar un resumen semanal. Registrar tiempo, errores y cuántas veces actualizan un mismo dato. Usar proyectos ficticios y consentimiento para cualquier registro.
- Preparar bibliotecas de prueba de 100, 1 000 y 5 000 notas con nombres repetidos, relaciones rotas, tareas recurrentes y notas protegidas. Documentar equipo, versión y método.
- Separar los filtros portables de favoritos, recientes y otros criterios dependientes del perfil. Definir qué pasa al importar una vista que apunta a una carpeta ausente.
- Revisar [biblioteca](./src/lib/library.ts), [tareas](./src/lib/tasks.ts), [paneles](./src/lib/visual.ts) y [planificación](./src/lib/planning.ts). Registrar qué datos ya entrega el índice y qué exige leer el cuerpo de una nota.

**Salida** — Una prueba reproducible del recorrido actual, un conjunto de datos reutilizable y un contrato de filtros con ejemplos válidos e inválidos.

### Semanas 3 y 4 · Insertar una vista desde la biblioteca

- Añadir «Insertar vista» y el comando `/consulta`. Ofrecer un selector de carpeta, etiqueta, propiedad, orden y columnas. Permitir configurar el bloque sin escribir YAML.
- Reutilizar `filterCards` sobre las tarjetas permitidas del espacio activo. Conservar los criterios como copia editable. Los resultados se actualizan con las notas. Cambiar la vista original no modifica la copia.
- Empezar con lista y tabla de lectura. Mostrar el número de coincidencias, los filtros aplicados, el estado vacío y una acción para abrir el origen.
- Si un filtro no se puede representar, explicarlo antes de insertar. Si su destino desaparece, ofrecer repararlo. Nunca ampliar silenciosamente la consulta.

Ejemplo de configuración para el bloque de consulta.

```yaml
version: 1
source: notes
filter:
  property: estado
  value: activo
  sort: Título
view: table
columns: [title, estado, fecha]
```

**Salida** — La biblioteca y el bloque devuelven los mismos identificadores para 20 combinaciones de filtros portables. La vista sobrevive a guardar, cerrar y reabrir.

### Semanas 5 a 7 · Unificar tareas y progreso

- Añadir a `/kanban` un selector entre tarjetas locales y tareas de una consulta. Mantener intactas las tarjetas existentes. Para las casillas usar dos estados, pendiente y completada. El modo local conserva sus tres columnas.
- Crear una operación común para Mis tareas y el tablero. Antes de escribir, validar revisión, posición y texto original. Si el archivo cambió, recargar y pedir que se confirme la tarea correcta. No resolver duplicados por título.
- Aplicar las reglas existentes de fechas y repeticiones. Una tarea recurrente reprogramada vuelve a estar pendiente. Mostrar esta regla al usuario.
- Añadir a `/progreso` la opción «Desde tareas». Mostrar numerador y denominador. Con cero tareas mostrar «Sin tareas». Mantener el contador manual para hábitos y objetivos.
- Resolver la edición de una nota abierta con cambios pendientes. La operación de deshacer se ejecuta sobre el documento de origen y comprueba su revisión.

**Salida** — El recorrido de lanzamiento funciona con notas abiertas y cerradas. Probar tareas idénticas, cambios concurrentes, repetición diaria y semanal, cambio de espacio y deshacer. Ante cualquier duda sobre la identidad, bloquear la escritura y ofrecer abrir el origen.

### Semanas 8 y 9 · Resúmenes verificables

- Extender `/panel` y `/kpi` con selección de relación, propiedad y operación. Empezar con conteo, suma y promedio. Reutilizar los cálculos existentes.
- Mostrar «Ver registros» junto al resultado. Deduplicar por identificador. Para suma y promedio, distinguir un cero válido de un valor ausente. Indicar cuántos registros visibles carecen de valor numérico.
- Probar proyectos con importes 0, 20 y un campo vacío. El conteo es 3, la suma 20 y el promedio 10. El detalle debe explicar por qué participan dos valores.

**Salida** — Cada cifra se puede reproducir a partir de los orígenes visibles. Proteger, borrar o restaurar una nota actualiza el resultado sin reiniciar.

### Semanas 10 y 11 · Referencias de lectura en versión piloto

- Asignar un identificador estable al bloque cuando se comparte por primera vez. Resolver por espacio, nota y bloque. Empezar con decisiones y comparadores.
- Distinguir «Duplicar», que genera identidad propia, de «Insertar referencia», que apunta al original. Mostrar el origen y una acción para abrirlo.
- Detectar referencias circulares y destinos ausentes. Mostrar «Origen no disponible» sin exponer contenido anterior. Evitar que una copia importada apunte accidentalmente a otro espacio.
- Ensayar exportación e importación ZIP. Si la importación reasigna identificadores, reconstruir las referencias mediante un mapa explícito o dejarlas sin resolver.

**Salida** — Renombrar o mover el original conserva el enlace. Duplicar, eliminar, restaurar y cambiar de espacio produce resultados previsibles. Si falla la prueba de identidad, mantener la función fuera de la versión estable.

### Semana 12 y días 85 a 90 · Validación y entrega

- Repetir el recorrido con usuarios, comparar con la medición inicial y revisar los fallos de comprensión.
- Probar navegación por teclado, contraste, textos largos, zoom al 200 %, vista dividida y bloques ampliados en escritorio.
- Ejecutar pruebas frontend y Rust, compilación de producción, restauración de copia y apertura de notas antiguas. Documentar límites y recuperación en la [guía de Strand](./BIBLIOTECA.md).
- Publicar primero consultas y tareas si superan los criterios. Desactivar por separado las funciones experimentales sin eliminar sus datos Markdown.

## Criterios de lanzamiento

Son objetivos propuestos. Las mediciones reales quedan pendientes de la primera fase.

| Indicador | Método | Objetivo inicial |
|---|---|---|
| Comprensión | Cinco personas insertan una vista, completan una tarea y encuentran el origen sin ayuda | Al menos cuatro completan las tres acciones |
| Tiempo de resumen semanal | Comparar medianas antes y después con dos proyectos equivalentes, alternando el orden | Reducir al menos 30 % |
| Consistencia | Comparar lista, tablero, origen y progreso tras 100 operaciones automatizadas | Cero discrepancias después del guardado |
| Rendimiento local | Medir 50 cambios de filtro en 5 000 notas con índice cargado, en el mismo equipo | Percentil 95 inferior a 200 ms. Medir el arranque por separado |
| Privacidad | Inyectar texto de prueba en cuerpos protegidos y cambiar de espacio durante la actualización | Cero apariciones en resultados derivados, cachés de vista y exportaciones de esos resultados |
| Compatibilidad | Reabrir notas antiguas y probar ida y vuelta ZIP | Sin reescritura al abrir ni pérdida de bloques |

Las métricas se pueden obtener en sesiones de prueba y con datos sintéticos. No requieren enviar el contenido de notas a un servicio externo.

## Qué viene después

- **Si predomina la gestión de proyectos**, validar edición directa de `estado`, prioridades y fechas. Probar Gantt solo cuando existan dependencias entre tareas y fechas fiables.
- **Si predomina el estudio**, probar tarjetas de repaso a partir de una nota, calendario de revisión y cuestionarios locales. Medir cuántos usuarios completan una segunda sesión.
- **Si predomina el análisis técnico**, enlazar una tabla CSV con gráficos, indicadores y registros de experimentos. Medir si se puede reemplazar el CSV una sola vez y actualizar el informe completo.
- **Si predomina el trabajo en equipo**, investigar primero propiedad de los datos, permisos, funcionamiento sin conexión y resolución de conflictos. Estimar por separado el coste de operar servicios compartidos.

La primera decisión al finalizar el piloto será si conviene invertir en edición desde varias vistas. Si los usuarios consultan el resumen y prefieren editar la nota original, mantener las referencias de lectura y dedicar ese tiempo a mejorar navegación y recuperación.
