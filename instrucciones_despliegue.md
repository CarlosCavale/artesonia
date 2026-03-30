# Instrucciones para desplegar Artesonia en LiteSpeed

He creado un script automatizado para facilitar la implementación de Artesonia en tu servidor LiteSpeed. Este proceso ha sido diseñado para trabajar de forma aislada y no afectar a otros sitios web en tu servidor.

## Método 1: Implementación Automatizada (Recomendado)

### Preparación Local:

1. El archivo `artesonia-litespeed.zip` ya ha sido generado con el script `deploy-litespeed.sh`
2. He creado un script `install-artesonia.sh` que automatiza la instalación en el servidor

### Pasos para implementar:

1. **Sube los archivos al servidor**:
   - Conecta por SFTP/SCP a tu servidor (147.93.46.30) con el usuario root
   - Sube `artesonia-litespeed.zip` a la carpeta `/tmp/` del servidor
   - Sube `install-artesonia.sh` al directorio home del usuario root

2. **Ejecuta el script de instalación**:
   - Conéctate al servidor por SSH: `ssh root@147.93.46.30`
   - Da permisos de ejecución al script: `chmod +x ~/install-artesonia.sh`
   - Ejecuta el script: `~/install-artesonia.sh`
   - El script realizará todo el proceso de instalación automáticamente

3. **Verifica el resultado**:
   - Accede a http://artesonia.cl para verificar que la aplicación funciona correctamente
   - Si encuentras algún problema, revisa los logs: `tail -f /usr/local/lsws/logs/error.log`

## Método 2: Implementación Manual

Si prefieres realizar el proceso manualmente o el script automatizado falla, sigue estos pasos:

### 1. Preparación del servidor:

```bash
# Conecta por SSH
ssh root@147.93.46.30

# Crea directorios necesarios
mkdir -p /home/artesonia/public_html

# Descomprime la aplicación
unzip /tmp/artesonia-litespeed.zip -d /home/artesonia/public_html/

# Configura permisos
chown -R nobody:nobody /home/artesonia/public_html/
chmod 755 /home/artesonia/public_html/
find /home/artesonia/public_html/ -type f -name "*.js" -exec chmod 644 {} \;
chmod +x /home/artesonia/public_html/app.js /home/artesonia/public_html/start.js

# Instala dependencias
cd /home/artesonia/public_html/
npm install --production
```

### 2. Configuración vía panel web de LiteSpeed:

1. Accede al panel web: http://147.93.46.30:7080
   - Usuario: admin
   - Contraseña: BSjO5mfiNPEYDpCO

2. Configura el virtual host:
   - Ve a "Virtual Hosts" en el menú lateral
   - Si ya existe artesonia.cl, edítalo; si no, crea uno nuevo
   - Completa la información básica:
     * Virtual Host Name: artesonia.cl
     * Virtual Host Root: /home/artesonia
     * Config File: conf/vhosts/artesonia.cl/vhost.conf

3. Configura el contexto para Node.js:
   - En el virtual host, ve a la pestaña "Context"
   - Haz clic en "Add" para crear un nuevo contexto
   - Configura estos valores:
     * URI: /
     * Location: /home/artesonia/public_html/
     * Binary Path: /usr/bin/node
     * Application Type: Node
     * Startup File: start.js
     * Environment: NODE_ENV=production
   - Guarda la configuración

4. Reinicia LiteSpeed desde el panel web (botón "Graceful Restart")

### 3. Verificación:

- Accede a http://artesonia.cl para verificar que la aplicación funciona
- Prueba el formulario de contacto para asegurar que el backend funciona
- Revisa los logs si hay algún problema: `/usr/local/lsws/logs/error.log`

## Notas importantes:

- El proceso está diseñado para configurar SOLO el virtual host artesonia.cl
- No se modifican configuraciones globales del servidor
- Se realizan backups automáticos antes de cualquier cambio
- Todos los archivos y configuraciones se mantienen aislados de otros sitios

Si encuentras algún problema durante la implementación, por favor contáctame para asistencia adicional. 