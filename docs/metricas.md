# Qué cuenta Git Wrapped

El intervalo empieza el 1 de enero a medianoche en la zona elegida. El final exclusivo es el menor entre el instante de captura y el siguiente 1 de enero. La consulta mensual GraphQL termina un milisegundo antes de ese límite. REST amplía el inicio un segundo y el cliente vuelve a filtrar los timestamps de autoría. Las fechas del calendario se conservan como días civiles de GitHub. La zona horaria solo describe la conversión pedida, sin inferir un domicilio.

## Cobertura

Cada métrica guarda alcance, unidad, periodo, fuente, definición, denominador cuando procede y referencias a los ID de repositorio, acción o commit del snapshot. `complete` significa que se completó el muestreo definido. `partial` señala huecos o límites. `unavailable` usa valor nulo, por ejemplo una mediana sin muestra. Una fuente vacía consultada correctamente puede dar un cero. El alcance es el de los repositorios visibles en los grupos de contribuciones y los propios creados durante el intervalo.

El calendario de perfil puede mezclar actividad privada, restringida y pública. Solo se conservan sus fechas. Para los valores se reconstruye cada día con grupos públicos comprobables. Una contribución de commits puede representar un día. Sumamos su `commitCount`. Cada una de las otras contribuciones es una acción registrada por GitHub. Una revisión no implica necesariamente una PR distinta. El resultado excluye otros tipos de contribución y puede diferir del [perfil](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference).

Los commits inspeccionados son los de la rama por defecto devueltos por [List commits](https://docs.github.com/en/rest/commits/commits#list-commits) con filtro de autor, ID de usuario coincidente, tipo User y fecha explícita de autoría dentro del intervalo. El filtrado de fechas del servidor y los rebases pueden dejar fuera commits. Se elimina el duplicado por repositorio y SHA. Un mismo SHA en forks cuenta una vez en estadísticas globales y una por proyecto en análisis específicos.

Se hacen peticiones secuenciales, como máximo 180, con 15 segundos por solicitud y un reintento para 5xx. El proceso deja de pedir datos si se agota la cuota o hay Retry-After. Cada mes se consultan hasta 50 repositorios por familia y 100 registros por grupo. Se marcan los grupos saturados y las páginas pendientes. Los repositorios propios se recorren por fecha descendente hasta 10 páginas de 100. Se priorizan las ramas con contribuciones de commits y se inspeccionan hasta 40 repositorios con 10 páginas de 100 cada uno. Si se interrumpe el proceso, repite collect en otra carpeta para reutilizar las ramas completadas. Los datos parciales mantienen sus advertencias en el informe.

## Familias y criterios editoriales

- **Calendario**. Día activo significa al menos una acción pública. Se cuentan fechas distintas, racha entre fechas consecutivas, máximo diario, mes y día ISO de la semana por acciones. Los empates cronológicos favorecen la fecha más temprana. Las fechas se comparan como días civiles, también el 29 de febrero.
- **Ritmo**. Las 24 barras cuentan commits por hora de autoría en la zona indicada. Una sesión agrupa al menos dos commits consecutivos con saltos de hasta 45 minutos. No representa horas trabajadas. La mediana diaria excluye días sin commits. Para un número par se promedian los dos valores centrales.
- **Proyectos**. Los días por repositorio son distintos. La concentración divide los días del líder por la suma de pares repositorio y día. Sin denominador queda ausente. El líder mensual se decide por días, después por nombre con ordenación inglesa y por ID estable en caso de igualdad. Un guion indica mes sin señales. Las altas propias se cuentan aparte.
- **Colaboración y lenguajes**. PR, issues y revisiones cuentan contribuciones. Un proyecto ajeno es un repositorio cuyo propietario difiere del login. El lenguaje principal es el actual de cada repositorio activo con ese dato disponible. No se estiman bytes de código escritos por el usuario.
- **Asuntos**. Se toma la primera línea, se normaliza en NFKC, se pasa a minúsculas y se compactan espacios. El snapshot conserva SHA-256 del resultado, etiquetas locales y coincidencias de vocabulario, nunca el texto. Se ignoran merges en el detector de frases, asuntos de menos de siete caracteres y fórmulas triviales como initial commit. La expresión de Conventional Commits identifica un patrón de asunto, sin certificar cumplimiento integral de la especificación.

| Hallazgo | Evidencia mínima |
| --- | --- |
| Frase del año | Dos proyectos con igual huella y SHA diferentes. Se elige el grupo con más proyectos. |
| Regreso | Dos commits consecutivos de un proyecto con al menos 60 fechas completas intermedias, configurable con --gap-days. Gana la pausa más larga con cobertura completa. |
| Relevo | Cambio de líder que se mantiene al mes siguiente. Un mes sin datos interrumpe la comparación. Requiere cobertura GraphQL completa. |
| Fixes | Tres o más asuntos consecutivos de corrección en un proyecto con saltos de hasta 20 minutos. Se muestran extremos y minutos transcurridos. La etiqueta describe el asunto. |
| Día excepcional | Al menos diez días con commits y un máximo igual o superior a tres veces la mediana. Solo con cobertura REST completa. |
| Fin de semana | Al menos cuatro commits de un proyecto repartidos entre sábado y domingo consecutivos, sin otros commits observados del proyecto y con cobertura completa. También se detecta un 50 % o más del total global con diez commits como mínimo. |

Las coincidencias restantes se resuelven por orden estable de grupo y primera aparición. Los candidatos tienen puntuaciones por especificidad, con factor 0,6 para cobertura parcial. El guion local penaliza repetir una escena contigua o una métrica ya presentada. La semilla aporta una variación pequeña. Las escenas permitidas, referencias y límites se vuelven a comprobar al renderizar. Las duraciones mínimas están en [editor.ts](../src/story/editor.ts). Las transiciones solapan doce fotogramas salvo el corte directo. El plan reserva tiempo adicional según la longitud de los textos.
