# Margen

Notas transparentes al margen de lo que ves en pantalla: resume, explica con analogías, da contexto y separa lo estudiado de lo opinable.

## Poner en marcha

1. Abre `Margen-Setup.exe`. No está firmado, así que Windows puede avisar: «Más información» y «Ejecutar de todas formas».
2. En Ajustes, pulsa «Permitir» tras leer qué se envía.
3. Crea una clave en Claude Console y pégala. Se guarda cifrada con tu cuenta de Windows.
4. Instala la extensión del navegador con los pasos que muestra Ajustes. Sin ella, Margen no lee páginas web.

## Uso

- Detente unos segundos en una página o programa y la nota aparece en el hueco libre.
- «Profundizar» busca fuentes en la web. Solo ahí puede aparecer «estudiado», con su enlace.
- «Tira del hilo» abre un tema cercano o inesperado y lo guarda en el Recorrido.
- Ajustes muestra los atajos. Si otro programa ya usa uno, Margen elige otro.

## Qué sale del PC

- Web: el texto de la página y de sus comentarios, sin nombres de usuario.
- Programas: una imagen de esa ventana y su texto.
- Nunca: bancos, páginas de acceso, ventanas con un campo de contraseña, incógnito ni lo que excluyas.
- Notas rápidas: Claude Haiku 5.5. Profundizar: Claude Opus 5.6, que conserva los datos hasta 30 días.

## Si algo falla

`%APPDATA%\margen\registro.txt` guarda qué pasó: códigos y cantidades, nunca títulos, direcciones ni textos.

## Desarrollo

```
npm install
npm run sense   # compila el ayudante de Windows
npm start
npm test
npm run dist    # instalador; necesita una ruta corta (menos de unos 120 caracteres)
```
