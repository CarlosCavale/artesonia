#!/bin/bash

# Script de implementación de Artesonia en LiteSpeed
# Este script debe ejecutarse como usuario root en el servidor

# Variables de configuración
DOMAIN="artesonia.cl"
ROOT_DIR="/home/artesonia"
PUBLIC_DIR="$ROOT_DIR/public_html"
ZIP_FILE="/tmp/artesonia-litespeed.zip"

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}===== Iniciando implementación de Artesonia en LiteSpeed =====${NC}"

# 1. Verificar si el archivo ZIP existe
if [ ! -f "$ZIP_FILE" ]; then
  echo -e "${RED}Error: No se encuentra el archivo $ZIP_FILE${NC}"
  echo -e "${YELLOW}Asegúrate de subir artesonia-litespeed.zip a la carpeta /tmp/ del servidor${NC}"
  exit 1
fi

# 2. Backup de la configuración existente si existe
echo -e "${GREEN}Realizando backup de configuración existente...${NC}"
TIMESTAMP=$(date +%Y%m%d%H%M%S)
if [ -d "$PUBLIC_DIR" ]; then
  mkdir -p "$ROOT_DIR/backup_$TIMESTAMP"
  cp -r "$PUBLIC_DIR" "$ROOT_DIR/backup_$TIMESTAMP/" 2>/dev/null
  echo -e "${GREEN}✓ Backup guardado en $ROOT_DIR/backup_$TIMESTAMP/${NC}"
else
  echo -e "${YELLOW}⚠️ No se encontró directorio previo, creando nuevo...${NC}"
fi

# 3. Crear/limpiar directorio de instalación
echo -e "${GREEN}Preparando directorio de instalación...${NC}"
mkdir -p "$PUBLIC_DIR"
rm -rf "$PUBLIC_DIR/*" 2>/dev/null
echo -e "${GREEN}✓ Directorio preparado${NC}"

# 4. Descomprimir archivos
echo -e "${GREEN}Descomprimiendo archivos de la aplicación...${NC}"
unzip -q "$ZIP_FILE" -d "$PUBLIC_DIR"
if [ $? -ne 0 ]; then
  echo -e "${RED}Error al descomprimir archivos${NC}"
  exit 1
fi
echo -e "${GREEN}✓ Archivos descomprimidos correctamente${NC}"

# 5. Configurar permisos
echo -e "${GREEN}Configurando permisos...${NC}"
chown -R nobody:nobody "$PUBLIC_DIR"
chmod 755 "$PUBLIC_DIR"
find "$PUBLIC_DIR" -type f -name "*.js" -exec chmod 644 {} \;
find "$PUBLIC_DIR" -type f -name "*.json" -exec chmod 644 {} \;
find "$PUBLIC_DIR/src" -type d -exec chmod 755 {} \;
find "$PUBLIC_DIR/public" -type d -exec chmod 755 {} \;
chmod +x "$PUBLIC_DIR/app.js" "$PUBLIC_DIR/start.js"
echo -e "${GREEN}✓ Permisos configurados correctamente${NC}"

# 6. Verificar instalación de Node.js
echo -e "${GREEN}Verificando Node.js...${NC}"
if ! command -v node &> /dev/null; then
  echo -e "${YELLOW}⚠️ Node.js no encontrado, intentando instalar...${NC}"
  apt update
  apt install -y nodejs npm
  if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: No se pudo instalar Node.js${NC}"
    exit 1
  fi
fi
NODE_VERSION=$(node -v)
echo -e "${GREEN}✓ Node.js $NODE_VERSION disponible${NC}"

# 7. Instalar dependencias de la aplicación
echo -e "${GREEN}Instalando dependencias de Node.js...${NC}"
cd "$PUBLIC_DIR"
npm install --production
if [ $? -ne 0 ]; then
  echo -e "${RED}Error al instalar dependencias${NC}"
  exit 1
fi
echo -e "${GREEN}✓ Dependencias instaladas correctamente${NC}"

# 8. Crear configuración de virtual host para LiteSpeed
echo -e "${GREEN}Configurando virtual host en LiteSpeed...${NC}"

# Verificar si tenemos OpenLiteSpeed o LiteSpeed Enterprise
LSWS_DIR="/usr/local/lsws"
CONF_DIR="$LSWS_DIR/conf/vhosts/$DOMAIN"
VHOST_CONF="$CONF_DIR/vhost.conf"

# Crear directorio de configuración del vhost si no existe
mkdir -p "$CONF_DIR"

# Generar archivo de configuración para el virtual host
cat > "$VHOST_CONF" << EOF
docRoot                   $PUBLIC_DIR
vhDomain                  $DOMAIN
adminEmails               webmaster@$DOMAIN
enableGzip                1
enableIpGeo               1

index  {
  useServer               0
  indexFiles              index.html
}

scripthandler  {
  add                     lsapi:lsnode node
}

extprocessor lsnode {
  type                    lsapi
  address                 UDS://tmp/lshttpd/lsnode.sock
  maxConns                10
  env                     LSAPI_MAX_IDLE=300
  env                     LSAPI_KEEP_LISTEN=1
  env                     LSAPI_CHILDREN=10
  env                     NODE_ENV=production
  initTimeout             60
  retryTimeout            0
  persistConn             1
  respBuffer              0
  autoStart               1
  path                    /usr/bin/node
  backlog                 100
  instances               1
  extMaxIdleTime          300
  priority                0
  memSoftLimit            2047M
  memHardLimit            2047M
  procSoftLimit           400
  procHardLimit           500
}

context / {
  location                $PUBLIC_DIR
  allowBrowse             1
  enableExpires           1

  rewrite  {
    enable                0
  }

  addDefaultCharset       off

  phpIniOverride  {

  }
}

EOF

# Configurar el servlet del servidor lsnode
if [ -f "$LSWS_DIR/conf/httpd_config.conf" ]; then
  # Verificar si ya existe la configuración del servlet lsnode
  if ! grep -q "lsnode" "$LSWS_DIR/conf/httpd_config.conf"; then
    # Buscar la línea donde termina la sección de servlets
    LINE_NUM=$(grep -n "module cache {" "$LSWS_DIR/conf/httpd_config.conf" | cut -d: -f1)
    if [ -z "$LINE_NUM" ]; then
      LINE_NUM=$(grep -n "listener Default {" "$LSWS_DIR/conf/httpd_config.conf" | cut -d: -f1)
    fi

    if [ -n "$LINE_NUM" ]; then
      # Insertar la configuración del servlet lsnode antes de esa línea
      TEMP_FILE=$(mktemp)
      head -n $((LINE_NUM-1)) "$LSWS_DIR/conf/httpd_config.conf" > "$TEMP_FILE"
      
      cat >> "$TEMP_FILE" << EOF

scripthandler {
  add                     lsapi:lsnode node
}

EOF
      
      tail -n +$LINE_NUM "$LSWS_DIR/conf/httpd_config.conf" >> "$TEMP_FILE"
      mv "$TEMP_FILE" "$LSWS_DIR/conf/httpd_config.conf"
      echo -e "${GREEN}✓ Configuración de servlet lsnode añadida${NC}"
    fi
  else
    echo -e "${GREEN}✓ Servlet lsnode ya configurado${NC}"
  fi
fi

# Añadir virtual host a la configuración principal si no existe
if ! grep -q "virtualhost $DOMAIN" "$LSWS_DIR/conf/httpd_config.conf"; then
  # Buscar la línea donde termina la lista de virtual hosts
  LINE_NUM=$(grep -n "listener Default {" "$LSWS_DIR/conf/httpd_config.conf" | cut -d: -f1)
  
  if [ -n "$LINE_NUM" ]; then
    # Insertar el virtual host antes de esa línea
    TEMP_FILE=$(mktemp)
    head -n $((LINE_NUM-1)) "$LSWS_DIR/conf/httpd_config.conf" > "$TEMP_FILE"
    
    cat >> "$TEMP_FILE" << EOF

virtualhost $DOMAIN {
  vhRoot                  $ROOT_DIR
  configFile              $VHOST_CONF
  allowSymbolLink         1
  enableScript            1
  restrained              1
}

EOF
    
    tail -n +$LINE_NUM "$LSWS_DIR/conf/httpd_config.conf" >> "$TEMP_FILE"
    mv "$TEMP_FILE" "$LSWS_DIR/conf/httpd_config.conf"
    echo -e "${GREEN}✓ Virtual host añadido a la configuración principal${NC}"
  else
    echo -e "${YELLOW}⚠️ No se pudo encontrar el punto de inserción para el virtual host${NC}"
  fi
else
  echo -e "${GREEN}✓ Virtual host ya configurado${NC}"
fi

# 9. Reiniciar LiteSpeed
echo -e "${GREEN}Reiniciando servidor LiteSpeed...${NC}"
$LSWS_DIR/bin/lswsctrl restart
if [ $? -ne 0 ]; then
  echo -e "${RED}Error al reiniciar LiteSpeed${NC}"
  exit 1
fi
echo -e "${GREEN}✓ Servidor LiteSpeed reiniciado correctamente${NC}"

echo -e "${BLUE}===== Implementación completada con éxito =====${NC}"
echo -e "${GREEN}Puedes acceder a tu aplicación en: http://$DOMAIN${NC}"
echo -e "${YELLOW}Nota: Puede tomar unos minutos en estar completamente disponible${NC}"
echo -e "${GREEN}Si encuentras algún problema, consulta los logs en:${NC}"
echo -e "${YELLOW}$LSWS_DIR/logs/error.log${NC}"

# Mostrar información de depuración
echo -e "${BLUE}===== Información para depuración =====${NC}"
echo -e "${GREEN}Versión de Node.js:${NC} $(node -v)"
echo -e "${GREEN}Directorio de la aplicación:${NC} $PUBLIC_DIR"
echo -e "${GREEN}Archivo de configuración del virtual host:${NC} $VHOST_CONF"
echo -e "${GREEN}Comando para verificar estado de LiteSpeed:${NC} $LSWS_DIR/bin/lswsctrl status"
echo -e "${GREEN}Comando para ver logs:${NC} tail -f $LSWS_DIR/logs/error.log" 