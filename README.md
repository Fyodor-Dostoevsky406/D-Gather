# D-Gather

Programa de notas y resúmenes de información textual visibles en una pestaña, adaptable al margen de lo que ves en pantalla: resume, explica con analogías, da contexto y separa lo estudiado de lo opinable.

## Poner en marcha

1. Abre `D-Gather-Setup-1.1.3.exe`. No está firmado, así que Windows puede avisar: «Más información» y «Ejecutar de todas formas».
2. En Ajustes, pulsa «Permitir» tras leer qué se envía.
3. Crea una clave en una consola y pégala. Se guarda cifrada con tu cuenta de Windows.
4. Instala la extensión del navegador con los pasos que muestra Ajustes. Sin ella, D-Gather no lee páginas web.

## Uso

- Detente unos segundos en una página o programa y la nota aparece en el hueco libre.
- «Profundizar» busca fuentes en la web. Solo ahí puede aparecer «estudiado», con su enlace.
- «Tira del hilo» abre un tema cercano o inesperado y lo guarda en el Recorrido.
- Ajustes muestra los atajos. Si otro programa ya usa uno, D-Gather elige otro.

## Qué sale del PC

- Web: el texto de la página y de sus comentarios, sin nombres de usuario.
- Programas: una imagen de esa ventana y su texto.
- Nunca: bancos, páginas de acceso, ventanas con un campo de contraseña, incógnito ni lo que excluyas.
- Notas rápidas: Claude Haiku 5.5. Profundizar: Claude Opus 5.6, que conserva los datos hasta 30 días.

## Si algo falla

Ajustes, en «Estado», dice cuándo llegó la última página, cuándo se escribió la última nota y cuál fue el último fallo.

`%APPDATA%\margen\registro.txt` guarda qué pasó: códigos y cantidades, nunca títulos, direcciones ni textos.

## Desarrollo

```
npm install
npm run sense   # compila el ayudante de Windows
npm start
npm test
npm run dist    # instalador; necesita una ruta corta (menos de unos 120 caracteres)
```

Hasta la 1.0.1 el programa se llamó Margen. El identificador `com.margen.app` y la carpeta de datos `%APPDATA%\margen` no se cambian: así la actualización se instala encima y conserva la clave y los ajustes.
