#!/bin/bash

# Script para verificar que los certificados SSL están correctamente instalados
# y funcionando en OpenLiteSpeed

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

DOMAIN="artesonia.cl"
CERT_PATH="/etc/letsencrypt/live/${DOMAIN}"
VHOST_CONFIG="/usr/local/lsws/conf/vhosts/${DOMAIN}/vhost.conf"

# Directorios de Artesonia
ARTESONIA_ROOT="/home/artesonia"
ARTESONIA_PUBLIC="${ARTESONIA_ROOT}/public_html"

echo "=========================================="
echo "Verificación de Instalación SSL"
echo "=========================================="
echo ""

# Verificar archivos de certificado
echo "1. Verificando archivos de certificado..."
if [ -f "${CERT_PATH}/fullchain.pem" ] && [ -f "${CERT_PATH}/privkey.pem" ]; then
    echo -e "${GREEN}✓ Archivos de certificado encontrados${NC}"
    
    # Verificar que los archivos no están vacíos
    if [ -s "${CERT_PATH}/fullchain.pem" ] && [ -s "${CERT_PATH}/privkey.pem" ]; then
        echo -e "${GREEN}✓ Los archivos de certificado tienen contenido${NC}"
    else
        echo -e "${RED}❌ Los archivos de certificado están vacíos${NC}"
    fi
else
    echo -e "${RED}❌ Archivos de certificado no encontrados${NC}"
    exit 1
fi

# Verificar configuración del virtual host
echo ""
echo "2. Verificando configuración del virtual host..."
if [ -f "$VHOST_CONFIG" ]; then
    echo -e "${GREEN}✓ Archivo de configuración encontrado${NC}"
    
    if grep -q "ssl {" "$VHOST_CONFIG"; then
        echo -e "${GREEN}✓ Sección SSL encontrada en la configuración${NC}"
        
        # Verificar rutas de certificados
        KEY_FILE=$(grep "keyFile" "$VHOST_CONFIG" | awk '{print $2}' | tr -d ';')
        CERT_FILE=$(grep "certFile" "$VHOST_CONFIG" | awk '{print $2}' | tr -d ';')
        
        if [ -n "$KEY_FILE" ] && [ -n "$CERT_FILE" ]; then
            echo "   Key File: ${KEY_FILE}"
            echo "   Cert File: ${CERT_FILE}"
            
            if [ -f "$KEY_FILE" ] && [ -f "$CERT_FILE" ]; then
                echo -e "${GREEN}✓ Las rutas de certificados son válidas${NC}"
            else
                echo -e "${RED}❌ Las rutas de certificados no son válidas${NC}"
            fi
        else
            echo -e "${YELLOW}⚠️  No se encontraron rutas de certificados en la configuración${NC}"
        fi
    else
        echo -e "${RED}❌ Sección SSL no encontrada en la configuración${NC}"
        echo ""
        echo "Necesitas agregar la siguiente sección a ${VHOST_CONFIG}:"
        echo ""
        echo "ssl {"
        echo "  keyFile                 ${CERT_PATH}/privkey.pem"
        echo "  certFile                ${CERT_PATH}/fullchain.pem"
        echo "  certChain               1"
        echo "}"
    fi
else
    echo -e "${RED}❌ Archivo de configuración no encontrado${NC}"
fi

# Verificar que OpenLiteSpeed está corriendo
echo ""
echo "3. Verificando estado de OpenLiteSpeed..."
if systemctl is-active --quiet lsws || pgrep -x "litespeed" > /dev/null; then
    echo -e "${GREEN}✓ OpenLiteSpeed está corriendo${NC}"
else
    echo -e "${RED}❌ OpenLiteSpeed no está corriendo${NC}"
    echo "   Inicia con: /usr/local/lsws/bin/lswsctrl start"
fi

# Probar conexión HTTPS
echo ""
echo "4. Probando conexión HTTPS..."
if command -v curl &> /dev/null; then
    HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 https://${DOMAIN} 2>/dev/null || echo "000")
    
    if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "301" ] || [ "$HTTP_CODE" = "302" ]; then
        echo -e "${GREEN}✓ Conexión HTTPS exitosa (Código: ${HTTP_CODE})${NC}"
    else
        echo -e "${YELLOW}⚠️  Conexión HTTPS devolvió código: ${HTTP_CODE}${NC}"
    fi
    
    # Verificar certificado en la conexión
    CERT_INFO=$(echo | openssl s_client -servername ${DOMAIN} -connect ${DOMAIN}:443 2>/dev/null | openssl x509 -noout -dates 2>/dev/null)
    if [ -n "$CERT_INFO" ]; then
        echo -e "${GREEN}✓ Certificado SSL válido en la conexión${NC}"
        echo "$CERT_INFO" | sed 's/^/   /'
    else
        echo -e "${YELLOW}⚠️  No se pudo verificar el certificado en la conexión${NC}"
    fi
else
    echo -e "${YELLOW}⚠️  curl no está instalado, omitiendo prueba de conexión${NC}"
fi

# Verificar permisos
echo ""
echo "5. Verificando permisos..."
CERT_PERMS=$(stat -c "%a" "${CERT_PATH}/fullchain.pem" 2>/dev/null || stat -f "%OLp" "${CERT_PATH}/fullchain.pem" 2>/dev/null)
if [ "$CERT_PERMS" = "644" ] || [ "$CERT_PERMS" = "0644" ]; then
    echo -e "${GREEN}✓ Permisos de certificado correctos (${CERT_PERMS})${NC}"
else
    echo -e "${YELLOW}⚠️  Permisos de certificado: ${CERT_PERMS} (recomendado: 644)${NC}"
fi

# Verificar directorio de la aplicación
echo ""
echo "6. Verificando directorio de Artesonia..."
if [ -d "$ARTESONIA_PUBLIC" ]; then
    echo -e "${GREEN}✓ Directorio de aplicación encontrado${NC}"
    echo "   Ubicación: ${ARTESONIA_PUBLIC}"
    
    # Verificar que la aplicación está accesible
    if [ -f "${ARTESONIA_PUBLIC}/start.js" ] && [ -f "${ARTESONIA_PUBLIC}/app.js" ]; then
        echo -e "${GREEN}✓ Archivos principales de la aplicación encontrados${NC}"
    else
        echo -e "${YELLOW}⚠️  Algunos archivos principales no encontrados${NC}"
    fi
else
    echo -e "${YELLOW}⚠️  Directorio de aplicación no encontrado: ${ARTESONIA_PUBLIC}${NC}"
fi

echo ""
echo "=========================================="
echo "Resumen"
echo "=========================================="
echo ""
echo "Si todos los checks pasaron, tu certificado SSL está correctamente instalado."
echo ""
echo "Para verificar desde fuera del servidor, visita:"
echo "  https://www.ssllabs.com/ssltest/analyze.html?d=${DOMAIN}"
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

