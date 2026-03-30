require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const contactRoutes = require('./routes/contact');

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configura la carpeta pública
app.use(express.static(path.join(__dirname, '../public')));

// Rutas
app.use('/api', contactRoutes);

app.get('/estudioguitarra', (req, res) => {
  res.redirect(301, '/estudioguitarra/');
});

// Ruta para cualquier otra solicitud (SPA fallback)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Manejador de errores
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).send('¡Algo salió mal!');
});

// Si no se importa como módulo, iniciar el servidor
if (!module.parent) {
  const server = app.listen(PORT, () => {
    const isHostinger = process.env.NODE_ENV === 'production' && process.env.HOSTINGER_DOMAIN;
    if (isHostinger) {
      console.log(`Servidor en producción (Hostinger) corriendo en http://${process.env.HOSTINGER_DOMAIN}:${PORT}`);
    } else {
      console.log(`Servidor de desarrollo corriendo en http://localhost:${PORT}`);
    }
  });
}

module.exports = app;
