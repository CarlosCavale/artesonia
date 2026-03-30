# Instrucciones para Renovar Certificados SSL en Hostinger VPS

## Información del Servidor
- **Servidor**: root@147.93.46.30
- **Dominio**: artesonia.cl
- **Servidor Web**: OpenLiteSpeed
- **Proveedor de Certificados**: Let's Encrypt

## Estructura de Directorios en el Servidor

Los scripts están configurados con las siguientes rutas:

- **Directorio raíz de Artesonia**: `/home/artesonia`
- **Directorio público/web (aplicación)**: `/home/artesonia/public_html`
- **Configuración del virtual host**: `/usr/local/lsws/conf/vhosts/artesonia.cl/vhost.conf`
- **Certificados SSL**: `/etc/letsencrypt/live/artesonia.cl/`
- **Logs de OpenLiteSpeed**: `/usr/local/lsws/logs/error.log`

## Scripts Incluidos

Este paquete incluye cuatro scripts para gestionar tus certificados SSL (con prefijo `artesonia-` para distinguirlos de otros scripts):

1. **artesonia-ssl-check.sh** - Verifica el estado actual de los certificados
2. **artesonia-ssl-renew.sh** - Renueva los certificados SSL
3. **artesonia-ssl-verify.sh** - Verifica que la instalación SSL es correcta
4. **artesonia-ssl-setup-cron.sh** - Configura renovación automática con cron jobs

## Paso 1: Subir los Scripts al Servidor

### Opción A: Usando SCP (desde tu máquina local)

Abre una terminal en tu máquina local y ejecuta:

```bash
# Navega al directorio donde están los scripts
cd "/Users/carloscajiaovalenzuela/Library/Mobile Documents/com~apple~CloudDocs/SOFTWAREDEVELOP/Artesonia"

# Sube los cuatro scripts al servidor
scp artesonia-ssl-check.sh artesonia-ssl-renew.sh artesonia-ssl-verify.sh artesonia-ssl-setup-cron.sh root@147.93.46.30:/root/
```

### Opción B: Usando SFTP o cliente FTP

1. Conecta a tu servidor usando un cliente SFTP (FileZilla, Cyberduck, etc.)
2. Navega a `/root/`
3. Sube los cuatro archivos:
   - `artesonia-ssl-check.sh`
   - `artesonia-ssl-renew.sh`
   - `artesonia-ssl-verify.sh`
   - `artesonia-ssl-setup-cron.sh`

## Paso 2: Conectar al Servidor

Conecta por SSH al servidor:

```bash
ssh root@147.93.46.30
```

## Paso 3: Dar Permisos de Ejecución

Una vez conectado al servidor, ejecuta:

```bash
cd /root
chmod +x artesonia-ssl-check.sh
chmod +x artesonia-ssl-renew.sh
chmod +x artesonia-ssl-verify.sh
chmod +x artesonia-ssl-setup-cron.sh
```

## Paso 4: Verificar Estado Actual de los Certificados

Antes de renovar, verifica el estado actual:

```bash
./artesonia-ssl-check.sh
```

Este script te mostrará:
- Fecha de expiración del certificado actual
- Días restantes hasta la expiración
- Estado del certificado (válido, próximo a expirar, expirado)
- Información del emisor y sujeto
- Estado de OpenLiteSpeed

## Paso 5: Renovar los Certificados

### ✅ Método Webroot (Automático)

El script usa el método **webroot** de Let's Encrypt, que es:
- ✅ **Completamente automático** - No requiere intervención manual
- ✅ **Sin cambios en DNS** - No necesitas agregar registros TXT
- ✅ **Más rápido** - No hay que esperar propagación DNS
- ✅ **Ideal para renovación automática**

### Requisitos

Antes de ejecutar la renovación, asegúrate de:

1. **El servidor está corriendo** - OpenLiteSpeed debe estar activo
2. **El dominio es accesible** - Debe poder accederse vía HTTP (puerto 80)
3. **El directorio webroot existe** - `/home/artesonia/public_html` debe existir
4. **El servidor puede servir archivos estáticos** - La aplicación ya está configurada para servir `/.well-known/acme-challenge/`

### Ejecutar la Renovación

```bash
./artesonia-ssl-renew.sh
```

### Proceso de Renovación

El script realizará automáticamente:

1. **Verificación del directorio webroot** - Asegura que existe y tiene permisos correctos
2. **Creación del directorio de verificación** - Crea `.well-known/acme-challenge/` si no existe
3. **Renovación automática** - Certbot coloca archivos de verificación y Let's Encrypt los verifica vía HTTP
4. **Ajuste de permisos** - Configura permisos correctos en los certificados
5. **Reinicio de OpenLiteSpeed** - Aplica el nuevo certificado

**No necesitas hacer nada manualmente** - El proceso es completamente automático.

### ¿Cómo funciona?

1. Certbot coloca archivos de verificación en `/home/artesonia/public_html/.well-known/acme-challenge/`
2. Let's Encrypt accede a esos archivos vía HTTP: `http://artesonia.cl/.well-known/acme-challenge/[archivo]`
3. Si puede acceder a los archivos, verifica que controlas el dominio
4. Emite el certificado SSL
5. Certbot limpia los archivos temporales

## Paso 6: Verificar la Instalación

Después de la renovación, verifica que todo esté correcto:

```bash
./artesonia-ssl-verify.sh
```

Este script verificará:
- ✅ Archivos de certificado presentes y válidos
- ✅ Configuración SSL en OpenLiteSpeed
- ✅ Estado de OpenLiteSpeed
- ✅ Conexión HTTPS funcionando
- ✅ Permisos correctos

## Paso 7: Verificar desde el Navegador

1. Visita `https://artesonia.cl` en tu navegador
2. Haz clic en el candado en la barra de direcciones
3. Verifica que el certificado es válido y muestra la nueva fecha de expiración

## Verificación Externa

Puedes verificar tu certificado SSL usando herramientas externas:

- **SSL Labs**: https://www.ssllabs.com/ssltest/analyze.html?d=artesonia.cl
- **SSL Checker**: https://www.sslshopper.com/ssl-checker.html#hostname=artesonia.cl

## Solución de Problemas

### Error: "certbot no está instalado"

```bash
apt-get update
apt-get install -y certbot
```

### Error: "No se pueden verificar los archivos de verificación"

1. Verifica que OpenLiteSpeed está corriendo:
   ```bash
   systemctl status lsws
   ```

2. Verifica que el puerto 80 está abierto y accesible:
   ```bash
   curl -I http://artesonia.cl
   ```

3. Verifica que el directorio de verificación existe y es accesible:
   ```bash
   ls -la /home/artesonia/public_html/.well-known/acme-challenge/
   curl http://artesonia.cl/.well-known/acme-challenge/
   ```

4. Verifica que el servidor Node.js puede servir archivos estáticos en `/.well-known/acme-challenge/`
   - El archivo `src/server.js` debe tener la configuración para servir estos archivos

### Error: "OpenLiteSpeed no se reinicia"

```bash
# Reiniciar manualmente
/usr/local/lsws/bin/lswsctrl restart

# O con systemctl
systemctl restart lsws
```

### Error: "Los certificados no se aplican"

1. Verifica la configuración del virtual host:
   ```bash
   nano /usr/local/lsws/conf/vhosts/artesonia.cl/vhost.conf
   ```

2. Asegúrate de que la sección SSL tenga las rutas correctas:
   ```
   ssl {
     keyFile                 /etc/letsencrypt/live/artesonia.cl/privkey.pem
     certFile                /etc/letsencrypt/live/artesonia.cl/fullchain.pem
     certChain               1
   }
   ```

3. Reinicia OpenLiteSpeed:
   ```bash
   /usr/local/lsws/bin/lswsctrl restart
   ```

### Los certificados se renuevan pero el sitio muestra error

1. Verifica los logs de OpenLiteSpeed:
   ```bash
   tail -f /usr/local/lsws/logs/error.log
   ```

2. Verifica que los permisos son correctos:
   ```bash
   chmod 644 /etc/letsencrypt/live/artesonia.cl/*.pem
   chmod 755 /etc/letsencrypt/live/artesonia.cl
   ```

## Automatización de Renovación (Recomendado)

Con el método webroot, puedes automatizar completamente la renovación. Usa el script incluido para configurarlo fácilmente:

```bash
./artesonia-ssl-setup-cron.sh
```

Este script te ofrece tres opciones:

### Opción 1: Renovación Mensual
Renueva automáticamente el día 1 de cada mes a las 2 AM.

### Opción 2: Verificación Diaria Inteligente
Verifica diariamente y renueva solo si quedan menos de 30 días para expirar.

### Opción 3: Timer de Certbot (Recomendado)
Usa el sistema de renovación automática de Let's Encrypt. Es la forma más confiable y estándar.

El script también puede configurar un hook para reiniciar OpenLiteSpeed automáticamente después de cada renovación.

### Configuración Manual (Alternativa)

Si prefieres configurar manualmente:

```bash
# Editar crontab
crontab -e

# Verificar y renovar automáticamente cada mes (el día 1 a las 2 AM)
0 2 1 * * /root/artesonia-ssl-check.sh >/dev/null 2>&1 && /root/artesonia-ssl-renew.sh >>/var/log/artesonia-ssl-renew.log 2>&1

# O renovar automáticamente cuando queden menos de 30 días
0 3 * * * /root/artesonia-ssl-check.sh 2>&1 | grep -q "menos de 30 días" && /root/artesonia-ssl-renew.sh >>/var/log/artesonia-ssl-renew.log 2>&1
```

**Ventaja**: Con el método webroot, la renovación es completamente automática y no requiere intervención manual.

### Verificar Configuración de Cron

```bash
# Ver configuración actual
crontab -l

# Ver logs de renovación automática
tail -f /var/log/artesonia-ssl-renew.log
```

## Comandos Útiles para Artesonia

### Verificar la aplicación
```bash
# Ver contenido del directorio de la aplicación
ls -la /home/artesonia/public_html/

# Ver archivos principales
ls -la /home/artesonia/public_html/*.js

# Verificar que la aplicación está corriendo
ps aux | grep node
```

### Ver logs
```bash
# Logs de OpenLiteSpeed
tail -f /usr/local/lsws/logs/error.log

# Logs de acceso
tail -f /usr/local/lsws/logs/access.log
```

### Verificar configuración
```bash
# Ver configuración del virtual host
cat /usr/local/lsws/conf/vhosts/artesonia.cl/vhost.conf

# Ver configuración principal
grep -A 10 "virtualhost artesonia.cl" /usr/local/lsws/conf/httpd_config.conf
```

### Reiniciar servicios
```bash
# Reiniciar OpenLiteSpeed
/usr/local/lsws/bin/lswsctrl restart

# O con systemctl
systemctl restart lsws
```

## Recordatorios

Los certificados de Let's Encrypt expiran cada 90 días. Se recomienda:

- ✅ Verificar el estado cada mes: `./artesonia-ssl-check.sh`
- ✅ Renovar cuando queden menos de 30 días
- ✅ Mantener un calendario de renovación

## Contacto y Soporte

Si encuentras problemas durante la renovación:

1. Revisa los logs de certbot: `/var/log/letsencrypt/letsencrypt.log`
2. Revisa los logs de OpenLiteSpeed: `/usr/local/lsws/logs/error.log`
3. Verifica la documentación de Let's Encrypt: https://letsencrypt.org/docs/

---

**Última actualización**: $(date +%Y-%m-%d)
**Próxima renovación recomendada**: 30 días antes de la expiración

