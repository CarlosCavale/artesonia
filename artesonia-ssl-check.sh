#!/bin/bash

# Script para verificar el estado de los certificados SSL
# Dominio: artesonia.cl
# Servidor: root@147.93.46.30

echo "=========================================="
echo "Verificación de Certificados SSL"
echo "=========================================="
echo ""

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuración del dominio y rutas
DOMAIN="artesonia.cl"
CERT_PATH="/etc/letsencrypt/live/${DOMAIN}"

# Directorios de Artesonia
ARTESONIA_ROOT="/home/artesonia"
ARTESONIA_PUBLIC="${ARTESONIA_ROOT}/public_html"
VHOST_CONFIG="/usr/local/lsws/conf/vhosts/${DOMAIN}/vhost.conf"

# Verificar si el directorio del certificado existe
if [ ! -d "$CERT_PATH" ]; then
    echo -e "${RED}❌ Error: No se encontró el directorio de certificados en ${CERT_PATH}${NC}"
    exit 1
fi

# Verificar si los archivos de certificado existen
if [ ! -f "${CERT_PATH}/fullchain.pem" ] || [ ! -f "${CERT_PATH}/privkey.pem" ]; then
    echo -e "${RED}❌ Error: No se encontraron los archivos de certificado${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Archivos de certificado encontrados${NC}"
echo ""

# Obtener información del certificado
echo "Información del certificado:"
echo "----------------------------"

# Fecha de expiración
EXPIRY_DATE=$(openssl x509 -enddate -noout -in "${CERT_PATH}/fullchain.pem" | cut -d= -f2)
EXPIRY_EPOCH=$(date -d "$EXPIRY_DATE" +%s 2>/dev/null || date -j -f "%b %d %H:%M:%S %Y" "$EXPIRY_DATE" +%s 2>/dev/null)
CURRENT_EPOCH=$(date +%s)
DAYS_UNTIL_EXPIRY=$(( ($EXPIRY_EPOCH - $CURRENT_EPOCH) / 86400 ))

echo "Dominio: ${DOMAIN}"
echo "Fecha de expiración: ${EXPIRY_DATE}"
echo "Días hasta expiración: ${DAYS_UNTIL_EXPIRY} días"

# Verificar si está próximo a expirar
if [ $DAYS_UNTIL_EXPIRY -lt 0 ]; then
    echo -e "${RED}❌ CERTIFICADO EXPIRADO${NC}"
    NEEDS_RENEWAL=true
elif [ $DAYS_UNTIL_EXPIRY -lt 30 ]; then
    echo -e "${YELLOW}⚠️  Certificado expira en menos de 30 días - RENOVACIÓN RECOMENDADA${NC}"
    NEEDS_RENEWAL=true
elif [ $DAYS_UNTIL_EXPIRY -lt 60 ]; then
    echo -e "${YELLOW}⚠️  Certificado expira en menos de 60 días - Considerar renovación${NC}"
    NEEDS_RENEWAL=false
else
    echo -e "${GREEN}✓ Certificado válido por más de 60 días${NC}"
    NEEDS_RENEWAL=false
fi

echo ""

# Información del emisor
ISSUER=$(openssl x509 -issuer -noout -in "${CERT_PATH}/fullchain.pem" | cut -d= -f2-)
echo "Emisor: ${ISSUER}"

# Información del sujeto
SUBJECT=$(openssl x509 -subject -noout -in "${CERT_PATH}/fullchain.pem" | cut -d= -f2-)
echo "Sujeto: ${SUBJECT}"

echo ""

# Verificar certificados alternativos (www)
if [ -d "/etc/letsencrypt/live/www.${DOMAIN}" ]; then
    echo "Certificado para www.${DOMAIN} encontrado:"
    WWW_EXPIRY_DATE=$(openssl x509 -enddate -noout -in "/etc/letsencrypt/live/www.${DOMAIN}/fullchain.pem" | cut -d= -f2)
    echo "  Fecha de expiración: ${WWW_EXPIRY_DATE}"
fi

echo ""
echo "=========================================="
echo "Verificación de OpenLiteSpeed"
echo "=========================================="

# Verificar si OpenLiteSpeed está corriendo
if systemctl is-active --quiet lsws || pgrep -x "litespeed" > /dev/null; then
    echo -e "${GREEN}✓ OpenLiteSpeed está corriendo${NC}"
else
    echo -e "${YELLOW}⚠️  OpenLiteSpeed no parece estar corriendo${NC}"
fi

# Verificar directorio de la aplicación Artesonia
echo ""
echo "Verificando directorio de Artesonia..."
if [ -d "$ARTESONIA_PUBLIC" ]; then
    echo -e "${GREEN}✓ Directorio de aplicación encontrado: ${ARTESONIA_PUBLIC}${NC}"
    
    # Verificar archivos principales
    if [ -f "${ARTESONIA_PUBLIC}/start.js" ]; then
        echo -e "${GREEN}✓ Archivo start.js encontrado${NC}"
    else
        echo -e "${YELLOW}⚠️  Archivo start.js no encontrado${NC}"
    fi
    
    if [ -f "${ARTESONIA_PUBLIC}/app.js" ]; then
        echo -e "${GREEN}✓ Archivo app.js encontrado${NC}"
    fi
else
    echo -e "${YELLOW}⚠️  Directorio de aplicación no encontrado: ${ARTESONIA_PUBLIC}${NC}"
fi

# Verificar configuración del virtual host
if [ -f "$VHOST_CONFIG" ]; then
    echo -e "${GREEN}✓ Archivo de configuración del virtual host encontrado${NC}"
    
    # Verificar si SSL está configurado
    if grep -q "ssl {" "$VHOST_CONFIG"; then
        echo -e "${GREEN}✓ SSL configurado en el virtual host${NC}"
        
        # Mostrar rutas de certificados configuradas
        echo ""
        echo "Rutas de certificados configuradas:"
        grep -A 3 "ssl {" "$VHOST_CONFIG" | grep -E "keyFile|certFile" | sed 's/^/  /'
    else
        echo -e "${YELLOW}⚠️  SSL no encontrado en la configuración del virtual host${NC}"
    fi
else
    echo -e "${YELLOW}⚠️  Archivo de configuración del virtual host no encontrado${NC}"
fi

echo ""
echo "=========================================="
echo "Resumen"
echo "=========================================="

if [ "$NEEDS_RENEWAL" = true ]; then
    echo -e "${YELLOW}⚠️  Se recomienda renovar el certificado${NC}"
    echo ""
    echo "Para renovar, ejecuta:"
    echo "  ./artesonia-ssl-renew.sh"
else
    echo -e "${GREEN}✓ El certificado está en buen estado${NC}"
fi

echo ""
echo "=========================================="
echo "Información de Directorios"
echo "=========================================="
echo ""
echo "Directorio raíz de Artesonia: ${ARTESONIA_ROOT}"
echo "Directorio público/web:       ${ARTESONIA_PUBLIC}"
echo "Configuración virtual host:   ${VHOST_CONFIG}"
echo "Certificados SSL:             ${CERT_PATH}"
echo ""
echo "Comandos útiles:"
echo "  - Ver logs: tail -f /usr/local/lsws/logs/error.log"
echo "  - Ver aplicación: ls -la ${ARTESONIA_PUBLIC}"
echo "  - Ver configuración: cat ${VHOST_CONFIG}"
echo ""

