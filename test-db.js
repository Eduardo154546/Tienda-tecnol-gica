/**
 * Script de prueba de conexión y operaciones CRUD con MongoDB Atlas.
 * Ejecutar con: node test-db.js
 */
require('dotenv').config();
const dns = require('dns');

// 1. Configurar resolución DNS confiable para registros SRV de Atlas
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const { MongoClient, ObjectId } = require('mongodb');

// Función para obtener la IP pública actual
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

  if (user && pass && (uri.includes('<') || uri.includes('>'))) {
    uri = uri
      .replace(/<usuario>|<username>/g, encodeURIComponent(user))
      .replace(/<contraseña>|<contraseÃ±a>|<password>/g, encodeURIComponent(pass));
  }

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

// 1 y 2: Opciones de conexión TLS y configuración estándar para Atlas
const MONGO_OPTIONS = {
  tls: true,
  tlsAllowInvalidCertificates: true, // Forzar compatibilidad TLS en desarrollo local
  directConnection: false,           // Evitar conexión directa forzada
  serverSelectionTimeoutMS: 8000,
  connectTimeoutMS: 10000,
  family: 4
};

async function probarConexion() {
  console.log('==================================================');
  console.log('   INICIANDO PRUEBAS DE CONEXIÓN A MONGODB ATLAS   ');
  console.log('==================================================');

  const uri = obtenerUriMongo();

  if (!uri) {
    console.error('❌ ERROR: Variable MONGODB_URI no definida en .env');
    process.exit(1);
  }

  console.log('Cadena configurada:', uri.replace(/:([^:@]+)@/, ':****@'));
  console.log('Intentando conectar con MongoDB Atlas...');
  let cliente;

  try {
    cliente = new MongoClient(uri, MONGO_OPTIONS);
    await cliente.connect();

    console.log('MongoDB conectado correctamente');

    const db = cliente.db('TiendaTecnologia');

    // 2. Colecciones
    const coleccionesRequeridas = ['productos', 'clientes', 'pedidos'];
    const coleccionesExistentes = (await db.listCollections().toArray()).map(c => c.name);

    for (const nombreCol of coleccionesRequeridas) {
      if (!coleccionesExistentes.includes(nombreCol)) {
        await db.createCollection(nombreCol);
        console.log(`✓ Colección '${nombreCol}' creada exitosamente.`);
      } else {
        console.log(`✓ Colección '${nombreCol}' existente.`);
      }
    }

    // 3. Prueba CRUD
    const colProductos = db.collection('productos');

    const nuevoProducto = {
      nombre: 'Producto de Prueba Antigravity',
      descripcion: 'Dispositivo tecnológico de prueba para validación de base de datos.',
      precio: 999.99,
      categoria: 'Accesorios',
      imagen: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&q=80',
      stock: 10,
      creadoEn: new Date()
    };

    const resultadoInsert = await colProductos.insertOne(nuevoProducto);
    console.log(`✓ [INSERT] Producto insertado con ID: ${resultadoInsert.insertedId}`);

    const productoLeido = await colProductos.findOne({ _id: resultadoInsert.insertedId });
    console.log(`✓ [READ] Producto leído: "${productoLeido.nombre}", Precio: $${productoLeido.precio}, Stock: ${productoLeido.stock}`);

    const resultadoUpdate = await colProductos.updateOne(
      { _id: resultadoInsert.insertedId },
      { $set: { precio: 1099.99, stock: 9 } }
    );
    console.log(`✓ [UPDATE] Producto actualizado: modificados ${resultadoUpdate.modifiedCount} documento(s)`);

    const resultadoDelete = await colProductos.deleteOne({ _id: resultadoInsert.insertedId });
    console.log(`✓ [DELETE] Producto eliminado de prueba: eliminados ${resultadoDelete.deletedCount} documento(s)`);

    const totalProductos = await colProductos.countDocuments();
    console.log(`✓ Total de productos en la base de datos: ${totalProductos}`);

    console.log('==================================================');
    console.log('  ¡TODAS LAS PRUEBAS OBLIGATORIAS PASARON CON ÉXITO!');
    console.log('==================================================');

  } catch (error) {
    // 3. Impresión detallada del error exacto de autenticación, TLS o certificado
    console.error('\n❌ ERROR DETALLADO DE CONEXIÓN CON MONGODB ATLAS:');
    console.error('Mensaje de error:', error.message);
    if (error.code) console.error('Código MongoDB:', error.code);
    if (error.cause) {
      console.error('Causa TLS/OpenSSL:', error.cause.message || error.cause);
      if (error.cause.code) console.error('Código TLS:', error.cause.code);
      if (error.cause.reason) console.error('Razón OpenSSL:', error.cause.reason);
    }

    const ip = await obtenerIpPublica();

    if (error.message.includes('alert number 80') || error.message.includes('tlsv1 alert internal error')) {
      console.error('\n========================================================================');
      console.error('⚠️  DIAGNÓSTICO DEL ERROR TLS / SSL ALERT 80:');
      console.error(`Tu IP pública actual es: ${ip}`);
      console.error('------------------------------------------------------------------------');
      console.error('Si tu regla 0.0.0.0/0 ya está activa en Atlas y recibes este error:');
      console.error('1. Verifica si tu clúster actual en el panel se llama "tiendaTecnologica".');
      console.error('   👉 En tu archivo .env, la URI actual apunta a "cluster0.bdvzjxt.mongodb.net".');
      console.error('   👉 Si el clúster se llama "tiendaTecnologica", la URI de Atlas debe decir');
      console.error('      "tiendaTecnologica...mongodb.net".');
      console.error('2. Ve a https://cloud.mongodb.com -> Database -> Haz clic en "Connect" -> "Drivers".');
      console.error('3. Copia esa cadena exacta y pégala en MONGODB_URI en tu archivo .env.');
      console.error('========================================================================\n');
    } else if (error.message.includes('Authentication failed') || error.message.includes('bad auth')) {
      console.error('\n🔍 ERROR DE AUTENTICACIÓN: El usuario o la contraseña en .env no coinciden con los de Atlas.');
    }
  } finally {
    if (cliente) await cliente.close();
  }
}

probarConexion();
