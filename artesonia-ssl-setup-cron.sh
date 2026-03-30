#!/bin/bash

# Script para configurar renovación automática de certificados SSL
# Dominio: artesonia.cl
# Servidor: root@147.93.46.30

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

SCRIPT_DIR="/root"
CHECK_SCRIPT="${SCRIPT_DIR}/artesonia-ssl-check.sh"
RENEW_SCRIPT="${SCRIPT_DIR}/artesonia-ssl-renew.sh"

echo "=========================================="
echo "Configuración de Renovación Automática SSL"
echo "=========================================="
echo ""

# Verificar que los scripts existen
if [ ! -f "$CHECK_SCRIPT" ] || [ ! -f "$RENEW_SCRIPT" ]; then
    echo -e "${RED}❌ Error: Los scripts de renovación no se encontraron${NC}"
    echo "Asegúrate de que los scripts estén en: ${SCRIPT_DIR}"
    exit 1
fi

echo -e "${GREEN}✓ Scripts encontrados${NC}"
echo ""

# Verificar que tienen permisos de ejecución
if [ ! -x "$CHECK_SCRIPT" ] || [ ! -x "$RENEW_SCRIPT" ]; then
    echo "Dando permisos de ejecución a los scripts..."
    chmod +x "$CHECK_SCRIPT" "$RENEW_SCRIPT"
    echo -e "${GREEN}✓ Permisos configurados${NC}"
fi

echo "Opciones de automatización:"
echo ""
echo "1. Renovar automáticamente cada mes (día 1 a las 2 AM)"
echo "2. Verificar diariamente y renovar si quedan menos de 30 días"
echo "3. Usar el timer de certbot (recomendado - renovación automática de Let's Encrypt)"
echo "4. Ver configuración actual de cron"
echo "5. Eliminar configuración de cron"
echo ""
read -p "Selecciona una opción (1-5): " option

case $option in
    1)
        echo ""
        echo "Configurando renovación mensual..."
        # Verificar si ya existe una entrada para estos scripts
        if crontab -l 2>/dev/null | grep -q "artesonia-ssl"; then
            echo -e "${YELLOW}⚠️  Ya existe una configuración de cron para artesonia-ssl${NC}"
            read -p "¿Deseas reemplazarla? (s/n): " -n 1 -r
            echo ""
            if [[ $REPLY =~ ^[SsYy]$ ]]; then
                # Eliminar entradas existentes
                crontab -l 2>/dev/null | grep -v "artesonia-ssl" | crontab -
            else
                echo "Operación cancelada."
                exit 0
            fi
        fi
        
        # Agregar nueva entrada
        (crontab -l 2>/dev/null; echo "0 2 1 * * ${CHECK_SCRIPT} >/dev/null 2>&1 && ${RENEW_SCRIPT} >>/var/log/artesonia-ssl-renew.log 2>&1") | crontab -
        echo -e "${GREEN}✓ Cron job configurado: Renovación mensual el día 1 a las 2 AM${NC}"
        echo ""
        echo "Los logs se guardarán en: /var/log/artesonia-ssl-renew.log"
        ;;
        
    2)
        echo ""
        echo "Configurando verificación diaria..."
        if crontab -l 2>/dev/null | grep -q "artesonia-ssl"; then
            echo -e "${YELLOW}⚠️  Ya existe una configuración de cron para artesonia-ssl${NC}"
            read -p "¿Deseas reemplazarla? (s/n): " -n 1 -r
            echo ""
            if [[ $REPLY =~ ^[SsYy]$ ]]; then
                crontab -l 2>/dev/null | grep -v "artesonia-ssl" | crontab -
            else
                echo "Operación cancelada."
                exit 0
            fi
        fi
        
        # Script que verifica y renueva si es necesario
        (crontab -l 2>/dev/null; echo "0 3 * * * ${CHECK_SCRIPT} 2>&1 | grep -q 'menos de 30 días' && ${RENEW_SCRIPT} >>/var/log/artesonia-ssl-renew.log 2>&1") | crontab -
        echo -e "${GREEN}✓ Cron job configurado: Verificación diaria a las 3 AM${NC}"
        echo ""
        echo "Renovará automáticamente si quedan menos de 30 días para expirar."
        echo "Los logs se guardarán en: /var/log/artesonia-ssl-renew.log"
        ;;
        
    3)
        echo ""
        echo "Configurando timer de certbot..."
        echo ""
        echo "El timer de certbot es la forma recomendada de renovar certificados."
        echo "Renueva automáticamente cuando quedan menos de 30 días."
        echo ""
        
        # Verificar si certbot está instalado
        if ! command -v certbot &> /dev/null; then
            echo -e "${RED}❌ Error: certbot no está instalado${NC}"
            echo "Instala certbot con: apt-get update && apt-get install -y certbot"
            exit 1
        fi
        
        # Habilitar y activar el timer
        systemctl enable certbot.timer
        systemctl start certbot.timer
        
        # Verificar estado
        if systemctl is-active --quiet certbot.timer; then
            echo -e "${GREEN}✓ Timer de certbot habilitado y activo${NC}"
            echo ""
            echo "Próxima ejecución programada:"
            systemctl list-timers certbot.timer --no-pager
        else
            echo -e "${YELLOW}⚠️  El timer de certbot no se pudo iniciar${NC}"
            echo "Intenta manualmente: systemctl start certbot.timer"
        fi
        
        # Configurar hook para reiniciar OpenLiteSpeed después de renovación
        echo ""
        echo "¿Deseas configurar un hook para reiniciar OpenLiteSpeed después de renovación?"
        read -p "Configurar hook? (s/n): " -n 1 -r
        echo ""
        
        if [[ $REPLY =~ ^[SsYy]$ ]]; then
            HOOK_DIR="/etc/letsencrypt/renewal-hooks/deploy"
            mkdir -p "$HOOK_DIR"
            
            cat > "${HOOK_DIR}/restart-litespeed.sh" << 'EOF'
#!/bin/bash
# Reiniciar OpenLiteSpeed después de renovación de certificado
/usr/local/lsws/bin/lswsctrl restart || systemctl restart lsws
EOF
            
            chmod +x "${HOOK_DIR}/restart-litespeed.sh"
            echo -e "${GREEN}✓ Hook configurado: OpenLiteSpeed se reiniciará automáticamente después de renovación${NC}"
        fi
        ;;
        
    4)
        echo ""
        echo "Configuración actual de cron:"
        echo "=============================="
        crontab -l 2>/dev/null | grep -E "(artesonia-ssl|certbot)" || echo "No se encontraron entradas relacionadas con SSL"
        echo ""
        echo "Timer de certbot:"
        systemctl list-timers certbot.timer --no-pager 2>/dev/null || echo "Timer de certbot no está activo"
        ;;
        
    5)
        echo ""
        echo "Eliminando configuración de cron para artesonia-ssl..."
        if crontab -l 2>/dev/null | grep -q "artesonia-ssl"; then
            crontab -l 2>/dev/null | grep -v "artesonia-ssl" | crontab -
            echo -e "${GREEN}✓ Configuración de cron eliminada${NC}"
        else
            echo -e "${YELLOW}⚠️  No se encontró configuración de cron para artesonia-ssl${NC}"
        fi
        ;;
        
    *)
        echo -e "${RED}❌ Opción inválida${NC}"
        exit 1
        ;;
esac

echo ""
echo "=========================================="
echo "Configuración completada"
echo "=========================================="
echo ""
echo "Para verificar la configuración:"
echo "  crontab -l"
echo ""
echo "Para ver logs de renovación (si se configuró):"
echo "  tail -f /var/log/artesonia-ssl-renew.log"
echo ""

