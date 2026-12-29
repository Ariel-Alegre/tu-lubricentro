# Tu Lubricentro para Windows

Aplicación de escritorio con el panel existente, base de datos e imágenes locales. Clientes, vehículos, servicios, productos, stock, pedidos a proveedores, ventas, tickets y estadísticas funcionan en la PC. El historial online por QR es un servicio opcional que controla el administrador raíz.

## Iniciar desde este proyecto

Necesitás Node.js 22. Desde PowerShell:

```powershell
cd C:\proyecto-reactnative\tulubricentro\client-desktop
npm install
npm start
```

Las dependencias ya se instalaron en este equipo. `npm start` prepara una copia del código del API y compila **únicamente la interfaz de escritorio con Vite**; no ejecuta el build de Next.js ni modifica `client/out`.

## Habilitar un comercio

1. Publicá los cambios de `server` en Railway y los de `client` en tu hosting, usando tu proceso habitual.
2. Entrá a `/root/login` y abrí el listado de lubricentros en el panel raíz.
3. Registrá el comercio con su correo y contraseña. Activá **App de escritorio**.
4. Si contrató el servicio adicional, activá **Historial online y QR**. El cobro de la suscripción se administra por fuera del sistema; el switch controla el acceso, no realiza cobros.
5. Abrí la app en la PC del comercio y vinculala con ese correo y contraseña. Esta primera vinculación requiere Internet. Después el acceso y las operaciones habituales son locales.

La instalación comienza con una base vacía: **no descarga automáticamente clientes, productos ni ventas de la versión web**. Podés importar los productos con Excel. Cada instalación tiene su propia base; no es una base compartida entre varias PCs o sucursales.

El listado de lubricentros y los perfiles comerciales son exclusivos de la edición web. Los comercios con App de escritorio activada no aparecen en ese listado ni tienen perfil público; conservan únicamente el historial por enlace/QR cuando esté habilitado. La app no incluye Contactanos y encontranos, Horario de atención ni Mi lubricentro. Si desactivás App de escritorio desde root, el comercio vuelve a la edición web y reaparece en el listado y su perfil público siempre que su estado sea Activo. Esto no transfiere los datos locales de la PC al sistema web.

Desactivar el acceso online desde root no bloquea la gestión local adquirida por pago único. Desactivar **App de escritorio** revoca sus dispositivos para futuras conexiones online; deberán volver a vincularse después de habilitarlos. El programa instalado puede seguir trabajando offline.

## Historial online y privacidad

Cuando está habilitado, se publican únicamente patente, marca/modelo, servicios y fechas, productos utilizados como texto, kilometraje, observaciones y garantía. Nombre/teléfono del cliente, importes, catálogo, stock y ventas quedan en la PC.

Los cambios se sincronizan después de guardar. Se envían solo los vehículos modificados. Una conexión autenticada por Socket.IO recibe los cambios de plan desde root y actualiza inmediatamente el aviso y los permisos de WhatsApp y QR, sin recargar. Cada minuto también se consulta el acceso como respaldo y se reintenta lo pendiente. Si falta Internet, se sigue trabajando localmente; los cambios públicos se publican cuando regresa la conexión. Generar un QR nuevo requiere confirmar que el historial ya se publicó. Los enlaces usan `https://www.tulubricentro.com/{slug}/{patente}`, nunca la dirección local de la PC.

Esta sincronización no publica el catálogo ni las fotos de la PC en el perfil comercial de la web. El servicio online de esta edición está limitado al historial de vehículos.

En Clientes, abrí **WhatsApp → Agradecer la visita**. Si el historial online está vinculado y habilitado, la app sincroniza y agrega su enlace público al agradecimiento, junto con el nombre del comercio, el vehículo y la patente. Revisá el borrador y envialo desde tu WhatsApp; la app no envía mensajes automáticamente.

WhatsApp requiere Historial online y QR habilitado desde root. Sin ese servicio, al tocar WhatsApp aparece un aviso de actualización del plan, con una X y un botón Cerrar. No abre el menú ni permite enviar agradecimientos o recordatorios. Con el servicio activo, Agradecer la visita consulta el acceso actual y sincroniza antes de preparar el mensaje con su enlace. Ambos mensajes vuelven a comprobar el permiso al abrir WhatsApp. Si falta conexión o vinculación online, la app avisa para que puedas corregirlo y reintentar.

Si el comercio tiene únicamente el pago único, el aviso **“Hablá con tu proveedor y actualizá tu plan”** aparece únicamente al tocar WhatsApp, indicando el adicional de **$8.000 por mes** para historial online, QR y WhatsApp. No hay una alerta fija al iniciar o cambiar el plan. El aviso también se cierra al habilitar ese servicio desde root. La desactivación no impide usar los datos y las funciones locales.

La barra superior permite **Sincronizar historial** y **Vincular online**. Cambiar la contraseña en la app modifica el acceso local; la cuenta usada para vincular el servicio online se administra en root.

## Datos y copias de seguridad

Los archivos se guardan en la carpeta de datos del usuario de Windows, normalmente:

```text
%APPDATA%\tu-lubricentro-desktop\
  installation.json       Configuración y credencial online protegida por Windows
  workspace\database\    Base local persistente
  workspace\images\      Fotos locales
  backups\               Últimas siete copias diarias automáticas
```

Usá **Guardar copia** para exportar una copia `.tlbak` con la base y las imágenes. Guardala también fuera de esa PC. Las copias contienen información del negocio; la credencial online no se exporta. Los borradores del navegador y las preferencias de impresión no forman parte de la copia.

**Restaurar copia** valida el archivo, pide confirmación y reinicia. Conserva los datos anteriores y limpia la vinculación online para que puedas revisar el comercio restaurado antes de volver a sincronizar. También se puede restaurar desde la pantalla inicial. Una reinstalación o actualización no elimina los datos del usuario.

## Generar el instalador

Desde Windows, cuando quieras generar el archivo para entregar:

```powershell
cd C:\proyecto-reactnative\tulubricentro\client-desktop
npm run package
```

El instalador x64 queda en `release/Tu-Lubricentro-1.0.0-Instalador.exe`. Incluye la interfaz, el API local y el motor de datos; el comercio no necesita instalar Node.js ni PostgreSQL. No se generó el instalador durante esta implementación. La firma de distribución de Windows no está configurada.

## Comprobaciones

La importación de productos no tiene un máximo fijo de filas y admite archivos `.xlsx` de hasta 100 MB. Omite imágenes y hojas ajenas a Productos. Los envíos grandes se leen por filas en el API local y se guardan en lotes dentro de una sola transacción; si falla un producto se revierte toda la importación. Se mantienen controles de tamaño y memoria.

Estadísticas incluye la rentabilidad bruta de productos pagados: ventas con costo registrado, costo de mercadería, ganancia y margen. El costo del catálogo se conserva en cada venta; en Venta rápida puede cargarse un costo unitario opcional. Las ventas anteriores sin costo se indican como cálculo parcial y nunca se estiman con el costo actual. La mano de obra se muestra por separado y no se descuentan gastos del negocio.

```powershell
npm test
npm run test:ui
npm run test:startup
```

Las pruebas usan bases temporales y datos ficticios. La prueba de interfaz abre Electron con una ventana oculta. No usa la base de Railway ni envía mensajes reales. Para comprobar la integración online del servidor: `node --test tests/desktop-history.test.cjs` dentro de `server`.

La app utiliza PGlite local para conservar las consultas/transacciones PostgreSQL existentes ([documentación](https://pglite.dev/docs/api)). Electron mantiene el panel aislado del acceso directo a Node y comunica las operaciones permitidas mediante preload ([documentación](https://www.electronjs.org/docs/latest/tutorial/security)). Las actualizaciones del motor de datos requieren revisar la compatibilidad de las copias; su versión se fijó en `0.5.17`.
