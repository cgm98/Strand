# Biblioteca de Strand

Abre la biblioteca con **Ctrl + Mayús + L**. Arrastra los separadores para ajustar las columnas. Puedes fijar una nota para verla primero o marcarla como favorita para recuperarla desde la colección correspondiente. Entrada reúne las notas sin carpeta y Recientes muestra las actualizadas en los últimos siete días.

## Crear una vista

Combina una colección con carpeta, etiqueta, propiedad y texto. Elige una presentación y guarda la vista con un nombre. Si reutilizas ese nombre, se actualizan los filtros guardados. Las vistas, plantillas, favoritas y preferencias de panel se guardan en el perfil local.

La lista y la galería incluyen extractos. La tabla compacta los resultados. El tablero agrupa las notas por la propiedad `estado`. Para cambiar de grupo, edita esa propiedad en la nota. El calendario usa `fecha` en formato `AAAA-MM-DD` o la última modificación. Para buscar en el cuerpo completo usa **Ctrl + K**.

Prueba la plantilla Proyecto y añade una Reunión vinculada al proyecto. Las relaciones se guardan en las propiedades YAML como `rel.nombre` con el identificador de la nota de destino.

## Consultar otras notas desde el editor

Escribe `/consulta` o abre la biblioteca, elige los filtros y pulsa **Insertar vista en la nota**. La biblioteca añade una lista o tabla al final de la nota activa. Los criterios se copian al Markdown. Cambiar después la vista guardada deja esa copia intacta. Las notas coincidentes se actualizan al guardar y refrescar el índice.

En **Filtros** puedes seleccionar una vista guardada, carpeta, etiqueta, texto, propiedad y orden. Las columnas se escriben separadas por comas. El título abre la nota original. La tabla permite cambiar `estado` al salir de la celda. Para borrar el campo o editar YAML complejo, abre la nota original.

Las colecciones Fijadas, Favoritas, Recientes y Protegidas no se pueden insertar. El orden de la tabla prescinde de las fijaciones personales. Las consultas excluyen notas protegidas y elementos de la papelera. Los filtros de texto usan el extracto de biblioteca. Para que una propiedad pueda aparecer, su cabecera YAML debe caber en los primeros 2 048 caracteres del índice.

### Seguir un proyecto

1. Crea una nota Proyecto. En dos notas Reunión selecciona ese proyecto en la propiedad de relación. Añade casillas Markdown y guarda.
2. Dentro del proyecto, inserta `/kanban`, pulsa **Usar tareas de notas** y en **Filtros** elige `rel.proyecto` como relación con esta nota. Se incluyen únicamente las notas que apuntan directamente al proyecto.
3. Marca una casilla. Cambia la línea correspondiente de la reunión y se actualiza Mis tareas. Al completar una tarea recurrente se genera la siguiente. El tablero conectado distingue pendientes y completadas. **Volver al bloque original** recupera las tarjetas manuales sin borrar el filtro.
4. En `/progreso` elige el mismo modo y filtros para consultar las cantidades y el porcentaje. Con cero tareas se muestra **Sin tareas**. También puedes cambiar la presentación de `/consulta` entre Tareas y Progreso.
5. En `/kpi` o `/panel` pulsa **Resumir notas relacionadas**. Elige la relación en **Filtros**. Sin relación se consideran todas las notas visibles que cumplan los demás criterios. Elige conteo, suma o promedio. **Ver registros** permite comprobar los datos. Un cero cuenta como valor numérico. Los campos vacíos se omiten del promedio.

Si hay cambios pendientes o la versión de origen cambió, guarda o recarga el origen antes de intentar la operación de nuevo. **Deshacer** recupera el último cambio de casilla o estado de la sesión si la versión sigue siendo la misma. Después de cerrar la aplicación utiliza el historial de la nota.

### Reutilizar una decisión o comparación

Pulsa **Permitir referencias** en `/decision` o `/comparador` y guarda la nota. En otro documento del mismo espacio inserta `/referencia`, elige la nota y el bloque. Los cambios se leen desde la versión guardada. **Convertir en copia** sustituye el enlace por un bloque independiente. La referencia solo guarda identificadores.

Si el origen está protegido, eliminado, en otro espacio o tiene identificadores de bloque duplicados, la referencia queda sin resolver. Para repararla elige **Cambiar origen**. Desactivar y volver a activar las referencias genera un nuevo identificador. El ZIP de Strand conserva los enlaces cuando se restauran los mismos identificadores y el mismo espacio.

## Captura y archivos

**Ctrl + Mayús + N** abre una ventana de captura rápida. El atajo global predeterminado es **Ctrl + Alt + N** y se configura en Preferencias. Requiere que Strand esté abierto y que el escritorio permita el registro del atajo. El borrador queda en almacenamiento local sin cifrar hasta guardarlo.

La biblioteca multimedia permite consultar referencias, buscar archivos idénticos e insertar adjuntos. El visor PDF extrae texto incrustado. Para reconocer texto de imágenes instala Tesseract con los idiomas español o inglés y asegúrate de que Strand pueda ejecutar `tesseract`. La grabación requiere permiso de micrófono y un motor web con MediaRecorder. Detén la grabación para guardar el archivo.

## Cálculos en tablas Markdown

Selecciona una columna y pulsa **Σ Suma**. La cabecera ocupa la fila 1. Escribe, por ejemplo, `=PROMEDIO(B2:B5)` para calcular la media de los valores numéricos. También se admiten SUMA, MIN, MAX y CONTAR. Al editar una celda verás la fórmula original. Los rangos son fijos y los cálculos ignoran texto y otras fórmulas.

## Historial, IA y privacidad

El historial Git requiere el ejecutable `git`. Guarda versiones manuales en la carpeta local `historial-git` y recupera una revisión como copia. En **Más → Historial Git y GitHub** verás la ruta del archivo local. Guardar una versión local no la publica.

Para vincular una cuenta instala [GitHub CLI](https://cli.github.com/) e inicia sesión desde la terminal con `gh auth login --hostname github.com --web`. En **Preferencias → GitHub** indica un repositorio privado existente con permiso de escritura y pulsa **Verificar y vincular**. Strand recuerda el destino en el perfil local. Las credenciales las gestiona GitHub CLI.

Selecciona una versión en el historial, revisa el contenido, la cuenta, la rama y la ruta. Pulsa **Subir esta versión a GitHub** para crear un archivo Markdown en `strand/<id codificado>/<revisión>.md` en la rama predeterminada. Cada versión tiene su propio archivo. Los adjuntos y las demás revisiones quedan fuera de la subida. El historial local no descarga cambios de GitHub.

Si cambias de cuenta en GitHub CLI, vuelve a vincular el destino. Desvincular en Strand no cierra la sesión de GitHub CLI ni borra archivos remotos. Proteger una nota impide nuevas subidas desde el historial y mantiene las copias ya publicadas.

El asistente admite un modelo instalado en Ollama y clientes de IA configurados. Revisa las notas que incluyes como contexto antes de enviarlas al cliente seleccionado.

Para proteger una nota usa una contraseña de al menos 12 caracteres y guárdala en un lugar seguro. Strand cifra el cuerpo y sus versiones en la base de datos con [age](https://docs.rs/age/latest/age/). Guarda manualmente los cambios del editor protegido. Sin contraseña no hay recuperación desde Strand.

**El título, las etiquetas, los adjuntos y sus referencias quedan visibles.** Proteger la nota tampoco elimina copias previas en Git, archivos ZIP, respaldos ni posibles restos en el almacenamiento de SQLite.

## Espacios de trabajo

Pulsa el nombre de Strand en la cabecera o abre **Más → Espacios de trabajo**. Principal sigue usando la base y los adjuntos originales. Crear un espacio vacío conserva el actual. Al elegir **Abrir y reiniciar**, Strand intenta guardar las notas pendientes y comprueba que la ventana de captura rápida esté cerrada antes de reiniciar.

Cada espacio adicional tiene su propia carpeta `spaces/<id>` con base SQLite, adjuntos e historial Git. La biblioteca, el borrador de captura, las extensiones, el lienzo y las pestañas se guardan por espacio en el perfil local. La separación sirve para organizar datos dentro de la misma cuenta del sistema.

### Espacios en el servidor MCP

Al iniciar, `strand-mcp` abre el espacio activo de Strand o Principal si todavía no se eligió otro. Usa `list_workspaces` para consultar el catálogo y el espacio actual. Para cambiar de espacio llama a `switch_workspace` con `{"workspace":"Equipo Demo"}` o con el identificador. Espera la confirmación antes de editar. Si falla, se mantiene la conexión anterior.

El cambio dura hasta que termine esa sesión MCP. No mueve notas ni cambia el escritorio u otras sesiones. Un cambio posterior en el escritorio tampoco redirige una sesión abierta. Para limitar el acceso del conector a un único archivo, configura `STRAND_DB_PATH` y reinicia el cliente. En ese caso el catálogo solo muestra la base configurada.

### Copias manuales y diarias

En **Más → Copia de seguridad** elige el contenido y pulsa **Guardar ZIP**. El espacio activo aparece seleccionado al abrir el diálogo.

- **Una carpeta** permite elegir el espacio y la ruta. Conserva la carpeta seleccionada, sus subcarpetas vacías o con contenido y los adjuntos de las notas incluidas. La copia comienza en la carpeta elegida, sin sus antecesoras.
- **Un espacio** incluye las notas de la raíz y todas sus carpetas. Puedes elegir otro espacio sin abrirlo.
- **Todos los espacios** genera un archivo ZIP con un ZIP independiente por espacio y un índice `strand-workspaces.json`. Para recuperar un espacio, extrae su ZIP, abre el espacio de destino y usa **Más → Importar notas → Archivo ZIP**. Strand omite los identificadores existentes.

La opción de papelera se limita al contenido elegido. El formato Markdown incluye etiquetas, fechas y adjuntos referenciados. No incluye historial de versiones, preferencias, lienzo ni Git. El archivo no añade cifrado. Si falla una parte de la copia, se conserva la copia anterior.

En **Preferencias → General** puedes activar la recuperación de pestañas. En **Preferencias → Respaldos** puedes activar un ZIP por día de uso. Se genera al activar la opción, al iniciar o al cambiar de día con la aplicación abierta. Se conservan los siete últimos en `daily-backups` dentro de los datos del espacio. El ZIP incluye las notas, la papelera y los adjuntos referenciados que admite la exportación. No incluye el perfil local, el lienzo, las extensiones ni el historial Git. Los archivos ZIP no añaden cifrado. Para recuperarlos usa **Más → Importar notas**.

## Lienzo, tareas y edición

- En **Más → Lienzo y conexiones**, añade ideas o selecciona una nota. **Con enlaces** incorpora sus enlaces de entrada y salida al lienzo. Pulsa el icono de enlace de dos tarjetas para unirlas visualmente. Estas líneas se guardan solo en el lienzo. Haz doble clic en una línea para quitarla. Arrastra el fondo para desplazarte, la cabecera de una tarjeta para moverla y usa la rueda para acercar o alejar. Quitar una tarjeta conserva la nota original.
- En **Más → Mis tareas** se reúnen las casillas Markdown. El botón de la tarea abre la nota. Elige fecha y hora, selecciona la repetición y pulsa **Aplicar**. Al completar una tarea recurrente desde este panel se crea su siguiente aparición. Por ejemplo, `- [ ] Revisar avances @fecha(2027-01-01T10:00,semanal)`. Los avisos aparecen en la aplicación mientras el espacio permanece abierto.
- **Alternar vista dividida** permite elegir otra nota para editar a la derecha. **Alternar concentración** oculta los paneles laterales. Ambas acciones están en **Más** y en la paleta.
- En **Archivos y grabaciones** alterna entre lista y cuadrícula. En el visor ampliado, las flechas recorren las fotografías al 100 % de zoom. Al ampliar más, las flechas desplazan la imagen.

## Modelos locales

Estas funciones son opcionales. Strand no instala programas ni descarga modelos por su cuenta. Las herramientas deben ser accesibles desde el entorno de la aplicación. El manifiesto Flatpak actual no incluye las herramientas de transcripción ni permite conectarse al Ollama del anfitrión.

- **Audio**. Instala FFmpeg y whisper.cpp con el ejecutable `whisper-cli`. En **Preferencias → Modelos locales** elige un modelo GGML multilingüe de Whisper en formato `.bin`. Abre un audio, selecciona el idioma y pulsa **Transcribir**. Se genera un WAV temporal mono de 16 kHz. Revisa el resultado antes de insertarlo o crear una nota. La transcripción no se guarda automáticamente al cerrar el visor.
- **Búsqueda por significado**. Con curl y Ollama instalados, prepara el modelo con `ollama pull embeddinggemma`. Inicia Ollama en el puerto local 11434. Pulsa **Ctrl + K → Por significado**, escribe la consulta y pulsa Intro. La aplicación envía la consulta y fragmentos de las notas guardadas del espacio al servicio de este equipo. Excluye la papelera y las notas protegidas. Los vectores se reutilizan en memoria por versión de nota durante la sesión. La búsqueda por texto sigue disponible sin modelos.

## Extensiones

En **Preferencias → Extensiones** importa un archivo JSON, revisa el comando, actívalo y búscalo con **Ctrl + P**. Las extensiones admiten `append` para añadir Markdown a la nota abierta sin proteger o `create` para crear una nota con el nombre del comando. Se sustituyen `{{fecha}}` y `{{hora}}` al ejecutar el comando. No se ejecutan scripts. Ejemplo de archivo `avance.json`.

```json
{
  "name": "Registrar avance",
  "action": "append",
  "text": "## Avance {{fecha}} · {{hora}}\n\n- [ ] "
}
```

## Bloques interactivos

En una línea vacía escribe `/` y el nombre de la herramienta. El botón de lápiz abre sus opciones YAML. El botón de ampliar abre una vista independiente. Las opciones guardadas con **Aplicar** se escriben en la propia nota. Los cambios de cámara, zoom y tipo de gráfico hechos en el visor son temporales.

| Comando       | Qué permite                                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/modelo`     | Importar GLB, glTF, OBJ, FBX, STL o PLY, girar la cámara, acercar y ver la malla.                                                                   |
| `/funcion`    | Seleccionar en el lápiz curvas, distribuciones (Normal), activaciones de IA (Sigmoide, GELU, SiLU), superficies, vectores o péndulo.                |
| `/grafico`    | Barras, líneas, series múltiples, anillo, dispersión (con tendencia y $R^2$), histograma, boxplot, mapa de calor, cascada, embudo, treemap o radar. |
| `/panel`      | Agrupar o tabular notas por propiedades (`count`, `sum`, `avg`, `min`, `max`, `filter`, `view: table`). Excluye notas protegidas.                   |
| `/kpi`        | Mostrar tarjetas compactas de indicadores con valor, variación `%` y barra de progreso contra una meta.                                             |
| `/datos`      | Explorar tablas CSV (pegadas o importadas) con filtro, orden, perfilado estadístico por columna y tabla dinámica (Pivot).                           |
| `/asiento`    | Registrar asientos contables de Debe y Haber con totales y validación automática de cuadre.                                                         |
| `/matriz`     | Evaluar una matriz de confusión (o pares `[real, predicho]`) con Exactitud, Precisión, Recall, F1 macro y MCC automáticos.                          |
| `/texto`      | Analizar métricas de escritura (palabras, lectura, meta, repeticiones) y tokens/chunks RAG con solapamiento configurable.                           |
| `/mapa`       | Explorar países sin conexión, mostrar puntos/rutas o colorear países por valor (mapa coroplético).                                                  |
| `/tiempo`     | Ordenar eventos por fecha y desplegar sus descripciones. Usa fechas AAAA-MM-DD o DD/MM/AAAA.                                                                     |
| `/pizarra`    | Dibujar y conectar objetos. Añadir imágenes y adjuntos.                                                                                             |
| `/multimedia` | Incrustar audio, vídeo, imágenes y páginas de PDF.                                                                                                  |

### Ejemplos para pegar en Markdown

Elige el tipo de gráfico con `type`. Los valores admitidos son `bar`, `line`, `pie` y `scatter`. Para sumar una propiedad en lugar de contar notas, añade `sum` al panel.

```strand-dashboard
title: Horas por proyecto
type: bar
property: proyecto
sum: horas
```

Para dibujar una curva usa `type: line` y una expresión de `x`. Las superficies admiten `x` e `y`. El control `a` permite explorar un parámetro. Se admiten expresiones matemáticas acotadas, sin scripts.

```strand-plot
type: surface
function: a*sin(sqrt(x^2+y^2))
x: [-10, 10]
y: [-10, 10]
a: 1
```

Para probar Three.js sin importar nada, inserta este ejemplo y gira el objeto con el ratón.

```strand-3d
shape: torus
autorotate: true
environment: studio
height: 420
```

Para usar un archivo pulsa **Importar**. También puedes usar `model: attachments/motor.glb` con un modelo ya guardado. Utiliza archivos autónomos de hasta 20 MB. Los recursos externos, las texturas en ficheros separados y los modelos que necesitan decodificadores adicionales pueden no cargarse. GLB con recursos integrados es la opción recomendada. Con WebGL 2 se muestran materiales y la primera animación disponible. Sin WebGL 2 se dibuja una malla simplificada por CPU.

### Pizarra y multimedia

En la pizarra, elige una forma y pulsa en el área de dibujo para colocarla. Arrastra con la mano para desplazarte y usa la rueda para cambiar el zoom. Mayús + clic selecciona varios objetos para agruparlos. La herramienta de flecha conecta dos objetos. Haz doble clic en un archivo para abrirlo. Las ediciones se incorporan al Markdown y siguen el autoguardado de la nota. El bloque admite hasta 1500 objetos y 500 000 caracteres. **Exportar vista** guarda el área visible como PNG, SVG o PDF de una página. Usa **Encuadrar** para incluir todo.

En **Archivos y grabaciones** puedes seleccionar un tramo de la onda de audio, escucharlo, exportarlo como WAV PCM de 16 bits a 16 kHz o vincularlo a una nota abierta. Los enlaces de fragmento conservan el audio completo y marcan el tramo seleccionado. La reproducción de MP4 y WebM depende de los códecs del sistema. **Editar imagen** permite recortar, girar y cambiar tamaño o compresión en una copia. El original se conserva.

Los datos del mapa proceden de Natural Earth a través de world-atlas. Las licencias de las bibliotecas visuales se incluyen en `public/visual-licenses.txt`.
