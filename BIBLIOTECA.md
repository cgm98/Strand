# Biblioteca de Strand

Abre la biblioteca con **Ctrl + Mayús + L**. Arrastra los separadores para ajustar las columnas. Puedes fijar una nota para verla primero o marcarla como favorita para recuperarla desde la colección correspondiente. Entrada reúne las notas sin carpeta y Recientes muestra las actualizadas en los últimos siete días.

## Crear una vista

Combina una colección con carpeta, etiqueta, propiedad y texto. Elige una presentación y guarda la vista con un nombre. Si reutilizas ese nombre, se actualizan los filtros guardados. Las vistas, plantillas, favoritas y preferencias de panel se guardan en el perfil local.

La lista y la galería incluyen extractos. La tabla compacta los resultados. El tablero agrupa las notas por la propiedad `estado`. Para cambiar de grupo, edita esa propiedad en la nota. El calendario usa `fecha` en formato `AAAA-MM-DD` o la última modificación. Para buscar en el cuerpo completo usa **Ctrl + K**.

Prueba la plantilla Proyecto y añade una Reunión vinculada al proyecto. Las relaciones se guardan en las propiedades YAML como `rel.nombre` con el identificador de la nota de destino.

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

Cada espacio adicional tiene su propia carpeta `spaces/<id>` con base SQLite, adjuntos e historial Git. La biblioteca, el borrador de captura, las extensiones, el lienzo y las pestañas se guardan por espacio en el perfil local. La separación sirve para organizar datos dentro de la misma cuenta del sistema. El servidor MCP sigue usando Principal salvo que se configure explícitamente `STRAND_DB_PATH`. Cambiar de espacio en Strand no cambia la base de un cliente MCP.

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

| Comando       | Qué permite                                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `/modelo`     | Importar GLB, glTF, OBJ, FBX, STL o PLY, girar la cámara, acercar y ver la malla.                                     |
| `/funcion`    | Seleccionar en el lápiz una curva, superficie, parametrización, campo vectorial o péndulo.                            |
| `/grafico`    | Comparar pares de valores mediante barras, líneas, anillo o dispersión.                                               |
| `/panel`      | Contar notas por una propiedad o sumar valores numéricos. Excluye notas protegidas.                                   |
| `/mapa`       | Explorar países sin conexión y mostrar puntos y rutas. Los puntos se escriben en orden de nombre, longitud y latitud. |
| `/tiempo`     | Ordenar eventos por fecha y desplegar sus descripciones. Usa fechas AAAA-MM-DD.                                       |
| `/pizarra`    | Dibujar y conectar objetos. Añadir imágenes y adjuntos.                                                               |
| `/multimedia` | Incrustar audio, vídeo, imágenes y páginas de PDF.                                                                    |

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
