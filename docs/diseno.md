# D-Gather: diseño aprobado (28-12-2026)

Se llamó Margen hasta la versión 1.0.1.

## Para qué
Un acompañante de lectura para el escritorio. Entiende lo que hay delante, adelanta lo valioso,
lo explica con analogías y abre caminos hacia otros temas. El fondo es la curiosidad: que
cualquier cosa en pantalla pueda enseñar algo.

## Qué hace
- Ejecutable de escritorio para Windows 11, con icono en la bandeja.
- Notas transparentes al margen: texto blanco geométrico, un único acento dorado, clics que las
  atraviesan salvo en sus enlaces.
- Busca el hueco libre de cada ventana. En el escritorio usa la franja oscura derecha y no tapa
  reloj, música, iconos ni coche. Se oculta a pantalla completa.
- En la web lee la página entera y los comentarios antes de que se baje hasta ellos.
- El contenido cambia según el caso: ciencia (conceptos y analogías), humor (contexto de la
  referencia), textos largos (resumen), programas (ayuda sobre lo que se está usando).
- Marcas: «estudiado» solo con una fuente encontrada y enlazada; el resto, «verificable» u «opinión».
- «Tira del hilo»: un tema cercano y otro inesperado por nota. Se guarda el recorrido.
- Privacidad: no lee bancos, contraseñas, chats privados ni ventanas de incógnito. Un atajo pausa.
- Tope de gasto mensual.

## Qué no hace
- No actúa por el usuario: no escribe, no pulsa, no publica.
- No da por comprobado algo que no ha comprobado.
- No analiza nada hasta que el usuario acepta qué se envía y pone su clave.

## Enfoques considerados
| Enfoque | A cambio de | Resultado |
|---|---|---|
| Claude por API | Pago por uso; el texto analizado sale del PC | **Elegido por el usuario** |
| Modelo local en la RTX 3060 | Explica peor; compite por la gráfica | Descartado |
| Mixto | Dos motores que mantener | Descartado |

Modelos: Haiku 5.5 para la pasada automática y Opus 5.6 al profundizar (corresponde a los costes
de 0,003 y 0,15 USD mostrados al usuario).

Base técnica (decisión del constructor): Electron por tipografía y transparencia; ayudante en C#
compilado con el compilador incluido en Windows para leer ventanas; extensión de Chrome/Edge para
leer páginas con la sesión del usuario.

## A criterio del constructor
Nombre definitivo, atajos, tamaños, tiempos de espera, lista inicial de exclusiones y formato del
recorrido.
