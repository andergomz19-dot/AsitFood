# Menú digital: estilo visual premium
Interfaz pública independiente de los paneles internos: fondo carbón, portada con logo y fotografía del catálogo, búsqueda sin acentos, categorías, tarjetas con fotografía, navegación táctil y carrito persistente. El acento se deriva del color comercial existente; para marcas casi neutras se usa naranja de contraste. No cambia la lógica de órdenes ni de cobro. La galería sigue usando los archivos S3 editables por el administrador. Los productos sin foto muestran un estado neutro.

## Fotografías QA
Ocho ilustraciones gastronómicas generadas para la simulación, no fotografías de los platillos reales del restaurante. WebP de 480×480, 21–40 KB por archivo. El script scripts/papuchos-photos-qa.ts las sube al bucket y vincula las imágenes a los ocho productos correspondientes, únicamente si no tienen fotos. El administrador puede reemplazarlas por fotografías reales. Los otros dieciséis productos no reciben imágenes incorrectas por asociación.


## Catálogo visual completo (QA)
Se agregan 16 ilustraciones WebP de 300×300 de productos restantes, para 24 productos de demostración. Las imágenes son ilustrativas y no garantizan porciones o presentación reales. El script de carga conserva las fotos existentes y no afecta otros restaurantes. El carrusel universal selecciona hasta seis productos disponibles con imagen, priorizando variedad de categorías; no implica promociones ni estadísticas de ventas. Se oculta al buscar o filtrar y no tiene autoplay.
