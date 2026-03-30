#!/bin/bash

# Script para renovar certificados SSL con Let's Encrypt
# Dominio: artesonia.cl
# Servidor: root@147.93.46.30
# Método: webroot (automático, sin intervención manual)

set -e  # Salir si hay algún error

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

DOMAIN="artesonia.cl"
WWW_DOMAIN="www.${DOMAIN}"
CERT_PATH="/etc/letsencrypt/live/${DOMAIN}"

# Directorios de Artesonia
ARTESONIA_ROOT="/home/artesonia"
ARTESONIA_PUBLIC="${ARTESONIA_ROOT}/public_html"
VHOST_CONFIG="/usr/local/lsws/conf/vhosts/${DOMAIN}/vhost.conf"

echo "=========================================="
echo "Renovación de Certificados SSL"
echo "=========================================="
echo ""
echo "Dominio: ${DOMAIN}"
echo "Dominio adicional: ${WWW_DOMAIN}"
echo ""

# Verificar que certbot está instalado
if ! command -v certbot &> /dev/null; then
    echo -e "${RED}❌ Error: certbot no está instalado${NC}"
    echo "Instala certbot con: apt-get update && apt-get install -y certbot"
    exit 1
fi

echo -e "${GREEN}✓ certbot encontrado${NC}"

# Verificar estado actual del certificado
echo ""
echo "Verificando certificado actual..."
if [ -d "$CERT_PATH" ]; then
    EXPIRY_DATE=$(openssl x509 -enddate -noout -in "${CERT_PATH}/fullchain.pem" 2>/dev/null | cut -d= -f2 || echo "No disponible")
    echo "Fecha de expiración actual: ${EXPIRY_DATE}"
else
    echo -e "${YELLOW}⚠️  No se encontró certificado existente. Se creará uno nuevo.${NC}"
fi

echo ""
echo -e "${BLUE}═══════════════════════════════════════${NC}"
echo -e "${BLUE}  RENOVACIÓN AUTOMÁTICA CON WEBROOT${NC}"
echo -e "${BLUE}═══════════════════════════════════════${NC}"
echo ""
echo "Este script usará el método webroot de certbot."
echo "✓ No requiere cambios en DNS"
echo "✓ Proceso completamente automático"
echo "✓ El servidor debe estar accesible desde internet"
echo ""
read -p "¿Continuar con la renovación? (s/n): " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[SsYy]$ ]]; then
    echo "Renovación cancelada."
    exit 0
fi

# Verificar que el directorio webroot existe y tiene permisos correctos
echo ""
echo "Verificando directorio webroot..."
if [ ! -d "$ARTESONIA_PUBLIC" ]; then
    echo -e "${RED}❌ Error: El directorio webroot no existe: ${ARTESONIA_PUBLIC}${NC}"
    exit 1
fi

# Crear directorio para archivos de verificación SSL si no existe
mkdir -p "${ARTESONIA_PUBLIC}/.well-known/acme-challenge"
chmod 755 "${ARTESONIA_PUBLIC}/.well-known" 2>/dev/null || true
chmod 755 "${ARTESONIA_PUBLIC}/.well-known/acme-challenge" 2>/dev/null || true
echo -e "${GREEN}✓ Directorio webroot verificado${NC}"

# Renovar certificado
echo ""
echo "=========================================="
echo "Iniciando renovación con certbot (webroot)..."
echo "=========================================="
echo ""
echo "Certbot colocará archivos de verificación en:"
echo "  ${ARTESONIA_PUBLIC}/.well-known/acme-challenge/"
echo ""
echo "Asegúrate de que el servidor esté corriendo y accesible desde internet."
echo ""

# Verificar si es renovación o primera vez
RENEW_FLAG=""
if [ -d "$CERT_PATH" ]; then
    echo "Certificado existente detectado. Usando --force-renewal para renovar..."
    RENEW_FLAG="--force-renewal"
else
    echo "Creando nuevo certificado..."
fi

# Ejecutar certbot con método webroot
certbot certonly \
    --webroot \
    -w ${ARTESONIA_PUBLIC} \
    --email admin@${DOMAIN} \
    --agree-tos \
    --no-eff-email \
    -d ${DOMAIN} \
    -d ${WWW_DOMAIN} \
    ${RENEW_FLAG} \
    --non-interactive

# Verificar si la renovación fue exitosa
if [ $? -eq 0 ]; then
    echo ""
    echo -e "${GREEN}✓ Certificado renovado exitosamente${NC}"
else
    echo ""
    echo -e "${RED}❌ Error durante la renovación del certificado${NC}"
    echo ""
    echo "Posibles causas:"
    echo "  - El servidor no está accesible desde internet"
    echo "  - El puerto 80 (HTTP) está bloqueado"
    echo "  - El directorio .well-known/acme-challenge no es accesible"
    echo "  - El servidor web no está corriendo"
    echo ""
    echo "Verifica que:"
    echo "  1. OpenLiteSpeed está corriendo"
    echo "  2. El puerto 80 está abierto"
    echo "  3. El dominio apunta correctamente al servidor"
    echo "  4. Puedes acceder a http://${DOMAIN}/.well-known/acme-challenge/"
    exit 1
fi

# Ajustar permisos de los certificados
echo ""
echo "Ajustando permisos de certificados..."
chmod 755 /etc/letsencrypt/live 2>/dev/null || true
chmod 755 /etc/letsencrypt/archive 2>/dev/null || true
chmod 755 /etc/letsencrypt/live/${DOMAIN} 2>/dev/null || true
chmod 755 /etc/letsencrypt/archive/${DOMAIN} 2>/dev/null || true
chmod 644 /etc/letsencrypt/live/${DOMAIN}/*.pem 2>/dev/null || true
chmod 644 /etc/letsencrypt/archive/${DOMAIN}/*.pem 2>/dev/null || true

echo -e "${GREEN}✓ Permisos ajustados${NC}"

# Verificar que los nuevos certificados existen
if [ ! -f "${CERT_PATH}/fullchain.pem" ] || [ ! -f "${CERT_PATH}/privkey.pem" ]; then
    echo -e "${RED}❌ Error: Los archivos de certificado no se encontraron después de la renovación${NC}"
    exit 1
fi

# Mostrar nueva fecha de expiración
NEW_EXPIRY_DATE=$(openssl x509 -enddate -noout -in "${CERT_PATH}/fullchain.pem" | cut -d= -f2)
echo ""
echo "Nueva fecha de expiración: ${NEW_EXPIRY_DATE}"

# Reiniciar OpenLiteSpeed para aplicar el nuevo certificado
echo ""
echo "Reiniciando OpenLiteSpeed para aplicar el nuevo certificado..."
/usr/local/lsws/bin/lswsctrl restart || systemctl restart lsws || true

sleep 3

# Verificar que OpenLiteSpeed está corriendo
if systemctl is-active --quiet lsws || pgrep -x "litespeed" > /dev/null; then
    echo -e "${GREEN}✓ OpenLiteSpeed reiniciado correctamente${NC}"
else
    echo -e "${YELLOW}⚠️  Verifica manualmente que OpenLiteSpeed esté corriendo${NC}"
fi

echo ""
echo "=========================================="
echo "Renovación completada"
echo "=========================================="
echo ""
echo -e "${GREEN}✓ Certificado renovado exitosamente${NC}"
echo ""
echo "Próximos pasos:"
echo "1. Verifica que el certificado se aplicó correctamente:"
echo "   ./artesonia-ssl-check.sh"
echo ""
echo "2. Verifica la instalación SSL:"
echo "   ./artesonia-ssl-verify.sh"
echo ""
echo "3. Prueba el sitio web:"
echo "   curl -I https://${DOMAIN}"
echo ""
echo "4. Verifica en el navegador que el certificado es válido"
echo ""
echo "=========================================="
echo "Información de Directorios"
echo "=========================================="
echo ""
echo "Directorio de aplicación:     ${ARTESONIA_PUBLIC}"
echo "Configuración virtual host:   ${VHOST_CONFIG}"
echo "Certificados SSL:             ${CERT_PATH}"
echo ""

