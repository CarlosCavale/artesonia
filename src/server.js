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

// Rutas API
app.use('/api', contactRoutes);

// Permitir servir archivos de verificación SSL de Let's Encrypt
// IMPORTANTE: Debe estar ANTES de la ruta catch-all (*)
// Esto es necesario para la renovación automática con método webroot
app.use('/.well-known/acme-challenge', express.static(
  path.join(__dirname, '../public/.well-known/acme-challenge'),
  { dotfiles: 'allow' }
));

// Estudio Guitarra: carpeta estática pública/estudioguitarra/ (index en /estudioguitarra/)
app.get('/estudioguitarra', (req, res) => {
  res.redirect(301, '/estudioguitarra/');
});

// Ruta para cualquier otra solicitud (SPA fallback)
// Debe estar DESPUÉS de las rutas específicas como /.well-known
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