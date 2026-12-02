/**
 * TechStore - Backend Server
 * Node.js + Express + MongoDB Atlas
 */

require('dotenv').config();
const dns = require('dns');

const esProduccion = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

// 1. Configurar resolución DNS confiable para registros SRV de Atlas (solo en desarrollo local)
if (!process.env.VERCEL) {
  try {
    dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
  } catch (e) {
    console.warn('Aviso DNS:', e.message);
  }
}

const express = require('express');
const cors = require('cors');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Función para obtener la IP pública actual del servidor
async function obtenerIpPublica() {
  try {
    const res = await fetch('https://api.ipify.org?format=json');
    const data = await res.json();
    return data.ip;
  } catch (e) {
    return '189.137.240.170';
  }
}

// 2. Lectura y preparación de URI estándar de MongoDB Atlas
function obtenerUriMongo() {
  let uri = (process.env.MONGODB_URI || '').trim();
  const user = (process.env.MONGODB_USERNAME || '').trim();
  const pass = (process.env.MONGODB_PASSWORD || '').trim();

  // Reemplazar placeholders si existen en la URI
  if (user && pass && (uri.includes('<') || uri.includes('>'))) {
    uri = uri
      .replace(/<usuario>|<username>/g, encodeURIComponent(user))
      .replace(/<contraseña>|<contraseÃ±a>|<password>/g, encodeURIComponent(pass));
  }

  // Asegurar parámetros requeridos de autenticación y reintento
  if (uri) {
    if (!uri.includes('authSource=')) {
      const sep = uri.includes('?') ? '&' : '?';
      uri = `${uri}${sep}authSource=admin`;
    }
    if (!uri.includes('retryWrites=')) {
      const sep = uri.includes('?') ? '&' : '?';
      uri = `${uri}${sep}retryWrites=true`;
    }
    if (!uri.includes('w=')) {
      const sep = uri.includes('?') ? '&' : '?';
      uri = `${uri}${sep}w=majority`;
    }
  }

  return uri;
}

const MONGO_URI = obtenerUriMongo();
const NOMBRE_BD = 'TiendaTecnologia';

// 1 y 2: Opciones de conexión TLS y configuración estándar para Atlas
const MONGO_OPTIONS = {
  tls: true,
  tlsAllowInvalidCertificates: !esProduccion, // Validar TLS estrictamente en producción
  directConnection: false,                    // Evitar conexión directa forzada a un solo nodo
  serverSelectionTimeoutMS: 8000,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 45000,
  family: 4                                   // Forzar IPv4 para evitar conflictos en Windows
};

let clienteMongo = null;
let db = null;
let promesaConexion = null;
let datosInicializados = false;
let estadoConexion = {
  conectado: false,
  mensaje: 'Iniciando conexión con MongoDB Atlas...',
  motivoError: null,
  ipActual: null
};

// Catálogo inicial con las 4 categorías solicitadas: Celulares, Audífonos, Accesorios, Computadoras
const PRODUCTOS_INICIALES = [
  {
    nombre: 'iPhone 15 Pro Max (256 GB) - Titanio Natural',
    descripcion: 'Diseño en titanio de grado aeroespacial, chip A17 Pro ultra veloz, botón de acción configurable y sistema de cámaras Pro con zoom óptico 5x.',
    precio: 25999,
    categoria: 'Celulares',
    imagen: 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=800&auto=format&fit=crop&q=80',
    stock: 12
  },
  {
    nombre: 'Samsung Galaxy S24 Ultra (512 GB) - Titanium Gray',
    descripcion: 'Pantalla Dynamic AMOLED 2X de 6.8", procesador Snapdragon 8 Gen 3 for Galaxy, S-Pen integrado, marco de titanio e inteligencia artificial Galaxy AI.',
    precio: 24499,
    categoria: 'Celulares',
    imagen: 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?w=800&auto=format&fit=crop&q=80',
    stock: 10
  },
  {
    nombre: 'Google Pixel 8 Pro (128 GB) - Obsidiana',
    descripcion: 'Pantalla Super Actua de 6.7", chip Google Tensor G3, funciones avanzadas de fotografía computacional con IA y 7 años de actualizaciones del SO.',
    precio: 18999,
    categoria: 'Celulares',
    imagen: 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=800&auto=format&fit=crop&q=80',
    stock: 15
  },
  {
    nombre: 'Sony WH-1000XM5 con Cancelación de Ruido',
    descripcion: 'Audífonos inalámbricos de diadema con cancelación de ruido activa líder en la industria, 8 micrófonos, audio de alta resolución y 30 horas de batería.',
    precio: 6799,
    categoria: 'Audífonos',
    imagen: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&auto=format&fit=crop&q=80',
    stock: 25
  },
  {
    nombre: 'Apple AirPods Pro (2.ª Generación) USB-C',
    descripcion: 'Cancelación activa de ruido hasta dos veces superior, modo ambiente adaptativo, audio espacial personalizado con seguimiento dinámico de la cabeza.',
    precio: 4999,
    categoria: 'Audífonos',
    imagen: 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=800&auto=format&fit=crop&q=80',
    stock: 30
  },
  {
    nombre: 'Bose QuietComfort Ultra Headphones',
    descripcion: 'Audio espacial inmersivo de última generación, cancelación de ruido de clase mundial con tecnología CustomTune y diseño prémium ultra cómodo.',
    precio: 7499,
    categoria: 'Audífonos',
    imagen: 'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=800&auto=format&fit=crop&q=80',
    stock: 14
  },
  {
    nombre: 'MacBook Pro 16" M3 Max (36 GB RAM, 1 TB SSD)',
    descripcion: 'Pantalla Liquid Retina XDR de 16 pulgadas, chip M3 Max con CPU de 14 núcleos y GPU de 30 núcleos. Rendimiento profesional para desarrollo y diseño.',
    precio: 52999,
    categoria: 'Computadoras',
    imagen: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80',
    stock: 8
  },
  {
    nombre: 'Laptop Gamer ASUS ROG Zephyrus G16 (RTX 4080)',
    descripcion: 'Pantalla OLED 2.5K de 240 Hz, procesador Intel Core Ultra 9 185H, 32 GB RAM LPDDR5X, 1 TB SSD y tarjeta gráfica NVIDIA GeForce RTX 4080.',
    precio: 42999,
    categoria: 'Computadoras',
    imagen: 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=800&auto=format&fit=crop&q=80',
    stock: 6
  },
  {
    nombre: 'Dell XPS 15 (Intel Core i9, 32 GB RAM, 1 TB SSD)',
    descripcion: 'Pantalla táctil OLED InfinityEdge 3.5K, chasis de aluminio mecanizado CNC con reposamanos de fibra de carbono y gráficos NVIDIA RTX 4060.',
    precio: 36999,
    categoria: 'Computadoras',
    imagen: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?w=800&auto=format&fit=crop&q=80',
    stock: 9
  },
  {
    nombre: 'Teclado Mecánico Custom Keychron Q1 Pro Wireless',
    descripcion: 'Teclado inalámbrico con distribución del 75%, cuerpo de aluminio CNC, interruptores mecánicos intercambiables en caliente (Hot-Swap) y soporte QMK/VIA.',
    precio: 3499,
    categoria: 'Accesorios',
    imagen: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=800&auto=format&fit=crop&q=80',
    stock: 20
  },
  {
    nombre: 'Monitor Curvo Alienware 34" QD-OLED (175 Hz)',
    descripcion: 'Panel Quantum Dot OLED con resolución WQHD (3440 x 1440), curvatura 1800R, tiempo de respuesta de 0.03 ms y cobertura DCI-P3 al 99.3%.',
    precio: 19999,
    categoria: 'Accesorios',
    imagen: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=800&auto=format&fit=crop&q=80',
    stock: 7
  },
  {
    nombre: 'Mouse Inalámbrico Logitech MX Master 3S',
    descripcion: 'Sensor de precisión Darkfield de 8,000 DPI con clics silenciosos, rueda de desplazamiento electromagnético MagSpeed y conectividad multidispositivo.',
    precio: 1999,
    categoria: 'Accesorios',
    imagen: 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=800&auto=format&fit=crop&q=80',
    stock: 35
  }
];

// Inicialización de colecciones y catálogo base
async function asegurarColeccionesYDatos() {
  try {
    const coleccionesRequeridas = ['productos', 'clientes', 'pedidos'];
    const coleccionesActuales = (await db.listCollections().toArray()).map(c => c.name);

    for (const nombre of coleccionesRequeridas) {
      if (!coleccionesActuales.includes(nombre)) {
        await db.createCollection(nombre);
        console.log(`✓ Colección '${nombre}' creada en MongoDB Atlas.`);
      }
    }

    const colProductos = db.collection('productos');
    const conteo = await colProductos.countDocuments();

    if (conteo < 4) {
      console.log('Sembrando catálogo tecnológico inicial en MongoDB Atlas...');
      if (conteo > 0) {
        await colProductos.deleteMany({ nombre: /Producto de Prueba/i });
      }
      await colProductos.insertMany(PRODUCTOS_INICIALES.map(p => ({ ...p, creadoEn: new Date() })));
      console.log('Catálogo inicial insertado con éxito en MongoDB Atlas.');
    }
  } catch (err) {
    console.error('Error al inicializar colecciones:', err.message);
  }
}

// Conexión principal reutilizable a MongoDB Atlas (compatible con entorno serverless)
async function conectarMongo(forzarReconexion = false) {
  if (!forzarReconexion && db && clienteMongo) {
    return true;
  }

  if (!forzarReconexion && promesaConexion) {
    return promesaConexion;
  }

  promesaConexion = (async () => {
    try {
      if (!process.env.VERCEL) {
        estadoConexion.ipActual = await obtenerIpPublica();
      } else {
        estadoConexion.ipActual = 'Vercel Serverless';
      }

      if (!MONGO_URI) {
        throw new Error('La variable MONGODB_URI no está configurada en el entorno');
      }

      if (forzarReconexion && clienteMongo) {
        try { await clienteMongo.close(); } catch (e) {}
        clienteMongo = null;
        db = null;
      }

      if (!clienteMongo) {
        clienteMongo = new MongoClient(MONGO_URI, MONGO_OPTIONS);
        await clienteMongo.connect();
      }

      db = clienteMongo.db(NOMBRE_BD);

      // Mensaje exacto requerido
      console.log('MongoDB conectado correctamente');
      estadoConexion.conectado = true;
      estadoConexion.mensaje = 'MongoDB conectado correctamente';
      estadoConexion.motivoError = null;

      if (!datosInicializados) {
        await asegurarColeccionesYDatos();
        datosInicializados = true;
      }
      return true;

    } catch (error) {
      estadoConexion.conectado = false;
      db = null;
      clienteMongo = null;

      // 3. Imprimir en consola los detalles exactos del error de TLS, autenticación o certificado
      console.error('\n❌ ERROR DETALLADO DE CONEXIÓN CON MONGODB ATLAS:');
      console.error(`Mensaje: ${error.message}`);
      if (error.code) console.error(`Código de error MongoDB: ${error.code}`);
      if (error.cause) {
        console.error(`Causa OpenSSL/TLS: ${error.cause.message || error.cause}`);
        if (error.cause.code) console.error(`Código TLS: ${error.cause.code}`);
        if (error.cause.reason) console.error(`Razón OpenSSL: ${error.cause.reason}`);
      }

      if (error.message.includes('alert number 80') || error.message.includes('tlsv1 alert internal error')) {
        estadoConexion.motivoError = 'IP_O_CLUSTER_PAUSADO';
        estadoConexion.mensaje = `El servidor de Atlas rechazó la conexión (SSL alert 80). Verifica que el clúster en tu archivo .env coincida con el clúster activo en Atlas.`;

        console.error('\n========================================================================');
        console.error('⚠️  DIAGNÓSTICO DEL ERROR TLS / SSL ALERT 80:');
        console.error('Atlas rechazó la negociación TLS. Revisa lo siguiente en tu panel web:');
        console.error('1. Verifica si tu clúster actual se llama "tiendaTecnologica" o "Cluster0".');
        console.error('2. Ve a https://cloud.mongodb.com -> Database -> Haz clic en "Connect" en tu clúster activo ->');
        console.error('   Selecciona "Drivers" y copia la cadena exacta a tu archivo .env.');
        console.error('========================================================================\n');
      } else if (error.message.includes('Authentication failed') || error.message.includes('bad auth')) {
        estadoConexion.motivoError = 'AUTH_FAILED';
        estadoConexion.mensaje = 'Error de autenticación: usuario o contraseña incorrectos en .env.';
        console.error('👉 Error de autenticación: Verifica el usuario y la contraseña en MongoDB Atlas -> Database Access.\n');
      }

      return false;
    } finally {
      promesaConexion = null;
    }
  })();

  return promesaConexion;
}

// Middleware para asegurar conexión lazy en entornos serverless antes de atender rutas /api
async function asegurarConexion(req, res, next) {
  if (!db && req.path !== '/reconnect') {
    await conectarMongo();
  }
  next();
}

app.use('/api', asegurarConexion);

// Middleware de verificación de conexión a BD
function verificarDb(req, res, next) {
  if (!db) {
    return res.status(503).json({
      error: `La base de datos MongoDB Atlas no está conectada. ${estadoConexion.mensaje}`,
      motivo: estadoConexion.motivoError,
      ipActual: estadoConexion.ipActual
    });
  }
  next();
}

/* ==============================================================
   RUTAS DE LA API REST
   ============================================================== */

app.get('/api/status', async (req, res) => {
  if (!db) {
    return res.json({
      conectado: false,
      mensaje: estadoConexion.mensaje,
      motivo: estadoConexion.motivoError,
      ipActual: estadoConexion.ipActual
    });
  }
  try {
    const colecciones = (await db.listCollections().toArray()).map(c => c.name);
    res.json({
      conectado: true,
      mensaje: 'MongoDB conectado correctamente',
      baseDatos: NOMBRE_BD,
      colecciones,
      ipActual: estadoConexion.ipActual
    });
  } catch (e) {
    res.status(500).json({ conectado: false, error: e.message });
  }
});

app.post('/api/reconnect', async (req, res) => {
  console.log('Reintentando conexión con MongoDB Atlas...');
  const ok = await conectarMongo(true);
  res.json({
    exito: ok,
    conectado: ok,
    mensaje: estadoConexion.mensaje,
    motivo: estadoConexion.motivoError,
    ipActual: estadoConexion.ipActual
  });
});

app.get('/api/productos', verificarDb, async (req, res) => {
  try {
    const { categoria, busqueda } = req.query;
    const filtro = {};

    if (categoria && categoria !== 'Todos') {
      filtro.categoria = categoria;
    }

    if (busqueda && busqueda.trim()) {
      filtro.$or = [
        { nombre: { $regex: busqueda.trim(), $options: 'i' } },
        { descripcion: { $regex: busqueda.trim(), $options: 'i' } }
      ];
    }

    const productos = await db.collection('productos').find(filtro).sort({ creadoEn: -1 }).toArray();
    res.json(productos);
  } catch (error) {
    res.status(500).json({ error: 'Error al consultar productos: ' + error.message });
  }
});

app.get('/api/productos/:id', verificarDb, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'ID de producto inválido' });
    }
    const producto = await db.collection('productos').findOne({ _id: new ObjectId(id) });
    if (!producto) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json(producto);
  } catch (error) {
    res.status(500).json({ error: 'Error al buscar el producto: ' + error.message });
  }
});

app.post('/api/productos', verificarDb, async (req, res) => {
  try {
    const { nombre, descripcion, precio, categoria, imagen, stock } = req.body;

    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del producto es obligatorio.' });
    }
    const precioNum = Number(precio);
    if (isNaN(precioNum) || precioNum <= 0) {
      return res.status(400).json({ error: 'El precio debe ser un número mayor a cero.' });
    }
    const stockNum = Number(stock);
    if (isNaN(stockNum) || stockNum < 0) {
      return res.status(400).json({ error: 'El stock debe ser un número entero mayor o igual a cero.' });
    }
    if (!categoria) {
      return res.status(400).json({ error: 'La categoría es obligatoria.' });
    }

    const nuevoProducto = {
      nombre: nombre.trim(),
      descripcion: (descripcion || '').trim(),
      precio: precioNum,
      categoria: categoria.trim(),
      imagen: (imagen || 'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=800&q=80').trim(),
      stock: Math.floor(stockNum),
      creadoEn: new Date()
    };

    const resultado = await db.collection('productos').insertOne(nuevoProducto);
    res.status(201).json({
      mensaje: 'Producto creado exitosamente en MongoDB Atlas',
      producto: { _id: resultado.insertedId, ...nuevoProducto }
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al insertar producto: ' + error.message });
  }
});

app.put('/api/productos/:id', verificarDb, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'ID de producto no válido' });
    }

    const { nombre, descripcion, precio, categoria, imagen, stock } = req.body;

    const actualizacion = {};
    if (nombre !== undefined) actualizacion.nombre = String(nombre).trim();
    if (descripcion !== undefined) actualizacion.descripcion = String(descripcion).trim();
    if (precio !== undefined) actualizacion.precio = Number(precio);
    if (categoria !== undefined) actualizacion.categoria = String(categoria).trim();
    if (imagen !== undefined) actualizacion.imagen = String(imagen).trim();
    if (stock !== undefined) actualizacion.stock = Math.max(0, Math.floor(Number(stock)));
    actualizacion.actualizadoEn = new Date();

    const resultado = await db.collection('productos').updateOne(
      { _id: new ObjectId(id) },
      { $set: actualizacion }
    );

    if (resultado.matchedCount === 0) {
      return res.status(404).json({ error: 'Producto no encontrado para actualizar' });
    }

    res.json({ mensaje: 'Producto actualizado exitosamente en MongoDB Atlas' });
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar producto: ' + error.message });
  }
});

app.delete('/api/productos/:id', verificarDb, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'ID de producto inválido' });
    }

    const resultado = await db.collection('productos').deleteOne({ _id: new ObjectId(id) });
    if (resultado.deletedCount === 0) {
      return res.status(404).json({ error: 'Producto no encontrado para eliminar' });
    }

    res.json({ mensaje: 'Producto eliminado exitosamente de MongoDB Atlas' });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar producto: ' + error.message });
  }
});

app.get('/api/clientes', verificarDb, async (req, res) => {
  try {
    const clientes = await db.collection('clientes').find().sort({ ultimaCompra: -1 }).toArray();
    res.json(clientes);
  } catch (error) {
    res.status(500).json({ error: 'Error al consultar clientes: ' + error.message });
  }
});

app.get('/api/pedidos', verificarDb, async (req, res) => {
  try {
    const pedidos = await db.collection('pedidos').find().sort({ fecha: -1 }).toArray();
    res.json(pedidos);
  } catch (error) {
    res.status(500).json({ error: 'Error al consultar pedidos: ' + error.message });
  }
});

app.post('/api/pedidos', verificarDb, async (req, res) => {
  try {
    const { cliente, items } = req.body;

    if (!cliente || !cliente.nombre?.trim() || !cliente.email?.trim()) {
      return res.status(400).json({ error: 'Nombre y correo electrónico del cliente son obligatorios.' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'El carrito no contiene productos.' });
    }

    const productosDetalle = [];
    let totalCalculado = 0;

    for (const item of items) {
      if (!ObjectId.isValid(item.productoId)) {
        return res.status(400).json({ error: `ID de producto inválido: ${item.productoId}` });
      }

      const cantidad = Math.floor(Number(item.cantidad));
      if (isNaN(cantidad) || cantidad <= 0) {
        return res.status(400).json({ error: 'La cantidad debe ser mayor a 0.' });
      }

      const prod = await db.collection('productos').findOne({ _id: new ObjectId(item.productoId) });
      if (!prod) {
        return res.status(404).json({ error: `El producto ya no existe en la tienda.` });
      }

      if (prod.stock < cantidad) {
        return res.status(400).json({
          error: `Stock insuficiente para "${prod.nombre}". Existencias disponibles: ${prod.stock}`
        });
      }

      const subtotal = prod.precio * cantidad;
      totalCalculado += subtotal;

      productosDetalle.push({
        productoId: prod._id,
        nombre: prod.nombre,
        precioUnitario: prod.precio,
        cantidad: cantidad,
        subtotal: subtotal
      });
    }

    for (const item of productosDetalle) {
      await db.collection('productos').updateOne(
        { _id: item.productoId },
        { $inc: { stock: -item.cantidad } }
      );
    }

    await db.collection('clientes').updateOne(
      { email: cliente.email.trim().toLowerCase() },
      {
        $set: {
          nombre: cliente.nombre.trim(),
          email: cliente.email.trim().toLowerCase(),
          telefono: (cliente.telefono || '').trim(),
          direccion: (cliente.direccion || '').trim(),
          ciudad: (cliente.ciudad || 'Ciudad de México').trim(),
          ultimaCompra: new Date()
        },
        $setOnInsert: {
          registradoEn: new Date()
        },
        $inc: {
          totalCompras: 1,
          montoAcumulado: totalCalculado
        }
      },
      { upsert: true }
    );

    const nuevoPedido = {
      folio: 'TCK-' + Math.floor(100000 + Math.random() * 900000),
      cliente: {
        nombre: cliente.nombre.trim(),
        email: cliente.email.trim().toLowerCase(),
        telefono: (cliente.telefono || '').trim(),
        direccion: (cliente.direccion || '').trim(),
        ciudad: (cliente.ciudad || '').trim()
      },
      items: productosDetalle,
      total: totalCalculado,
      estado: 'Completado',
      fecha: new Date()
    };

    const resultadoPedido = await db.collection('pedidos').insertOne(nuevoPedido);

    res.status(201).json({
      mensaje: '¡Pedido registrado exitosamente en MongoDB Atlas!',
      pedido: { _id: resultadoPedido.insertedId, ...nuevoPedido }
    });

  } catch (error) {
    res.status(500).json({ error: 'Error al registrar el pedido: ' + error.message });
  }
});

app.post('/api/seed', verificarDb, async (req, res) => {
  try {
    await db.collection('productos').deleteMany({});
    await db.collection('productos').insertMany(PRODUCTOS_INICIALES.map(p => ({ ...p, creadoEn: new Date() })));
    res.json({ mensaje: 'Catálogo reseteado con 12 productos tecnológicos en MongoDB Atlas.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Servir frontend
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Arrancar servidor Express solo en ejecución local (npm start / npm run dev)
if (require.main === module) {
  app.listen(PORT, async () => {
    console.log(`==================================================`);
    console.log(`  TechStore Backend Activo en http://localhost:${PORT}`);
    console.log(`  Base de datos objetivo: ${NOMBRE_BD}`);
    console.log(`==================================================`);

    await conectarMongo();
  });
}

// Exportar la app Express para Vercel Serverless Functions
module.exports = app;
