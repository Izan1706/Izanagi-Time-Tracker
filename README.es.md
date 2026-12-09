# Izanagi Time Tracker

**Un control horario personal, autoalojado y centrado en lo local, con calendario, plus de nocturnidad y previsión de nómina del 15 al 15.**

[English](README.md) | Español

Izanagi Time Tracker es una herramienta real que resuelve un problema real: llevar un control de los días trabajados, las horas nocturnas y el sueldo generado en cada periodo de nómina sin depender de un servicio de terceros. Está ajustada a una forma concreta de trabajar, y cada detalle —desde el calendario hasta el cálculo del periodo 15 a 15— existe porque se necesitaba en la práctica.

También forma parte de mi proceso de aprendizaje para desarrollar software de forma más eficiente con IA. He utilizado **OpenCode** como entorno de desarrollo asistido por IA y **DeepSeek** como modelo, iterando sobre la aplicación con requisitos, pruebas y mejoras reales.

> **Tarifas de ejemplo:** los valores por defecto de **10,00 €/hora** y **0,50 €/hora** de plus de nocturnidad son únicamente ejemplos. **No son un sueldo real.** Están incluidos para que la aplicación funcione desde el primer momento y puedan cambiarse por la cantidad que necesite cada usuario.

## Características

- Calendario mensual con navegación al mes anterior y siguiente.
- Varios turnos por día: nombre del evento, lugar, hora de entrada y hora de salida.
- Los días trabajados se marcan en verde y muestran el total de horas del día.
- Compatibilidad con turnos que cruzan medianoche (por ejemplo, 22:00 → 06:00).
- Plus de nocturnidad calculado automáticamente para las horas entre las 22:00 y las 06:00.
- Sueldo previsto del periodo 15 a 15 actual, calculado hasta el día de hoy.
- Dashboard con horas del mes, horas del periodo 15 a 15, sueldo base, nocturnidad y total.
- Historial de los 10 periodos de sueldo más recientes.
- Tema claro y oscuro con preferencia recordada.
- Diseño adaptable a escritorio y móvil.
- Almacenamiento local en JSON, sin base de datos ni servicios externos.
- Diálogo de confirmación personalizado al eliminar turnos.
- Sin dependencias en tiempo de ejecución: el servidor utiliza únicamente la librería estándar de Node.js.

## Tecnologías

- JavaScript vanilla, sin framework de frontend
- HTML5 y CSS3
- Servidor HTTP de Node.js
- Archivos JSON para la persistencia
- Node.js 18 o superior

## Puesta en marcha

```bash
git clone https://github.com/<tu-usuario>/izanagi-time-tracker.git
cd izanagi-time-tracker
npm start
```

No hay dependencias que instalar. Después abre:

```text
http://localhost:3000
```

También puedes ejecutarlo directamente:

```bash
node server.js
```

Para usar otro puerto:

```bash
PORT=8080 npm start
```

## Uso

1. Abre la aplicación y pulsa cualquier día del calendario.
2. Añade uno o varios turnos con nombre, lugar, hora de entrada y hora de salida.
3. El día se marca en verde y las horas trabajadas aparecen en el calendario.
4. Configura tu sueldo por hora y el plus de nocturnidad debajo del calendario.
5. Consulta el dashboard con las horas del mes, las horas del periodo actual y la previsión de sueldo.
6. Puedes editar o eliminar los turnos abriendo de nuevo el día.

La interfaz está en español.

## Lógica de nómina

- **Sueldo por horas:** horas trabajadas × sueldo por hora.
- **Plus de nocturnidad:** horas trabajadas entre las 22:00 y las 06:00 × plus por hora, prorrateado por minutos.
- **Periodo de nómina:** si hoy es antes del día 15, el periodo actual va del 15 del mes anterior al 15 del mes actual. A partir del día 15, va del 15 de este mes al 15 del mes siguiente.
- **Previsión:** el periodo actual se calcula desde su fecha de inicio hasta hoy, por lo que se actualiza a medida que se registran turnos.
- **Historial:** el periodo actual se actualiza automáticamente. Cuando un periodo se cierra, se finaliza y se conserva en el historial de sueldos.

## Datos y privacidad

Todos los datos permanecen en tu equipo:

- `data/eventos.json` — turnos agrupados por día.
- `data/ajustes.json` — sueldo por hora y plus de nocturnidad.
- `data/sueldos.json` — historial de sueldos.

El directorio de datos está excluido de Git mediante `.gitignore`, porque puede contener información personal sobre jornadas y salarios. El servidor crea los archivos JSON automáticamente la primera vez que se ejecuta.

La aplicación no realiza peticiones externas, no incluye analítica y escucha en `127.0.0.1` por defecto. Para reiniciarla, detén el servidor y elimina el contenido de `data/`; los archivos se volverán a crear en el siguiente arranque.

## Configuración

El sueldo por hora y el plus de nocturnidad se pueden cambiar directamente desde la aplicación. Se guardan en `data/ajustes.json` con esta forma:

```json
{
  "hourlyRate": 10,
  "nightPlus": 0.5
}
```

Recuerda que son valores de ejemplo, no una retribución real. Configura las cantidades que se apliquen a tu caso.

Si necesitas acceder desde otro dispositivo de tu red local:

```bash
HOST=0.0.0.0 npm start
```

## Notas de seguridad

Esta es una herramienta personal local y **no** incluye autenticación ni soporte multiusuario. No la expongas directamente a Internet. Si necesitas acceso remoto, colócala detrás de un proxy inverso de confianza con autenticación y HTTPS.

Medidas de seguridad incluidas en esta versión:

- Escucha en localhost por defecto.
- Content Security Policy estricta y cabeceras de seguridad habituales.
- Protección contra path traversal en los archivos estáticos.
- Validación de entrada y límite de tamaño en las peticiones a la API.
- Escritura atómica de los archivos JSON.
- Datos de ejecución excluidos del control de versiones.
- Sin scripts, fuentes, analítica o rastreo de terceros.

## Estructura del proyecto

```text
.
├── server.js
├── package.json
├── README.md
├── README.es.md
├── LICENSE
├── .gitignore
├── data/
│   └── .gitkeep
└── public/
    ├── index.html
    ├── styles.css
    ├── app.js
    ├── theme-init.js
    └── favicon.svg
```

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta [LICENSE](LICENSE).
