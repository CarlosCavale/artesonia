# Configuración de LiteSpeed para Artesonia

## Opción 1: Usando el Panel de Control (CyberPanel)

1. Ir a "Websites" y seleccionar artesonia.cl
2. Buscar "vHost Config" o "Node.js Setup"
3. Configurar con estos valores:
   - URI: /
   - Location: /home/artesonia/public_html/
   - Binario: /usr/bin/node
   - Application Type: Node
   - Startup File: start.js

## Opción 2: Configuración Manual de OpenLiteSpeed

1. Acceder a la consola WebAdmin (puerto 7080)
2. Ir a Virtual Hosts > artesonia.cl > Context
3. Añadir un nuevo contexto:
   - URI: /
   - Location: /home/artesonia/public_html/
   - Binary Path: /usr/bin/node
   - Application Type: Node
   - Startup File: start.js

4. Guardar y reiniciar el servidor:
   ```
   service lsws restart
   ```
