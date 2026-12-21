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
