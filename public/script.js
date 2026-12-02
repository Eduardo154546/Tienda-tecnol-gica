/**
 * TechStore - Frontend JavaScript
 * Conexión completa y en tiempo real con MongoDB Atlas a través de la API Express
 */

// Estado global de la aplicación
const estado = {
  productos: [],
  categoriaActual: 'Todos',
  busqueda: '',
  carrito: JSON.parse(localStorage.getItem('techstore_cart') || '[]'),
  vistaActual: 'store', // 'store' o 'admin'
  tabAdminActual: 'tab-productos'
};

// Formateador de moneda (Pesos Mexicanos MXN / USD estándar)
const formatearMoneda = (cantidad) => {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2
  }).format(cantidad);
};

// Formateador de fechas
const formatearFecha = (fechaString) => {
  if (!fechaString) return '---';
  const fecha = new Date(fechaString);
  return fecha.toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/* ==============================================================
   SISTEMA DE NOTIFICACIONES TOAST
   ============================================================== */
function mostrarToast(mensaje, tipo = 'success') {
  const contenedor = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${tipo}`;
  
  let icono = '✓';
  if (tipo === 'error') icono = '✕';
  if (tipo === 'warning') icono = '⚠';

  toast.innerHTML = `
    <span style="font-weight: bold; font-size: 1.1em;">${icono}</span>
    <span>${mensaje}</span>
  `;

  contenedor.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

/* ==============================================================
   VERIFICACIÓN DE CONEXIÓN CON MONGODB ATLAS
   ============================================================== */
async function verificarEstadoMongo() {
  const statusPill = document.getElementById('mongo-status-pill');
  const banner = document.getElementById('connection-alert-banner');
  const alertDesc = document.getElementById('alert-desc');

  try {
    const res = await fetch('/api/status');
    const data = await res.json();

    if (data.conectado) {
      statusPill.className = 'status-pill status-online';
      statusPill.innerHTML = `
        <span class="status-dot"></span>
        <span class="status-text">Atlas Conectado (${data.baseDatos})</span>
      `;
      if (banner) banner.style.display = 'none';
      return true;
    } else {
      statusPill.className = 'status-pill status-offline';
      statusPill.innerHTML = `
        <span class="status-dot"></span>
        <span class="status-text">Atlas: Requiere IP</span>
      `;

      if (banner) {
        banner.style.display = 'block';
        if (data.ipActual) {
          alertDesc.innerHTML = `Tu dirección IP actual (<strong>${data.ipActual}</strong>) no está en la lista blanca de MongoDB Atlas. Autorízala para que la tienda y el CRUD guarden datos reales:`;
        }
      }
      return false;
    }
  } catch (err) {
    statusPill.className = 'status-pill status-offline';
    statusPill.innerHTML = `
      <span class="status-dot"></span>
      <span class="status-text">Servidor Desconectado</span>
    `;
    if (banner) banner.style.display = 'block';
    return false;
  }
}

async function reintentarConexionAtlas() {
  const btn = document.getElementById('btn-reconnect-atlas');
  btn.disabled = true;
  btn.innerHTML = '<span>Probando conexión con Atlas...</span>';
  mostrarToast('Reintentando conexión con MongoDB Atlas...', 'warning');

  try {
    const res = await fetch('/api/reconnect', { method: 'POST' });
    const data = await res.json();

    if (data.conectado) {
      mostrarToast('¡MongoDB Atlas conectado correctamente!', 'success');
      await verificarEstadoMongo();
      await cargarProductos();
      if (estado.vistaActual === 'admin') {
        cargarProductosAdmin();
        cargarClientesAdmin();
        cargarPedidosAdmin();
        actualizarBadgesAdmin();
      }
    } else {
      mostrarToast(data.mensaje || 'Aún no se puede conectar. Asegúrate de haber guardado 0.0.0.0/0 en Atlas.', 'error');
      await verificarEstadoMongo();
    }
  } catch (e) {
    mostrarToast('Error al comunicar con el servidor: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span>🔄 Reintentar Conexión</span>';
  }
}

/* ==============================================================
   CONSULTA Y RENDERIZADO DE PRODUCTOS (TIENDA)
   ============================================================== */
async function cargarProductos() {
  const grid = document.getElementById('products-grid');
  const emptyState = document.getElementById('empty-products');
  const countLabel = document.getElementById('catalog-count');

  grid.innerHTML = `
    <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-dim);">
      <div style="font-size: 1.8rem; margin-bottom: 10px;">⚡</div>
      <p>Cargando catálogo en tiempo real desde MongoDB Atlas...</p>
    </div>
  `;

  try {
    const params = new URLSearchParams();
    if (estado.categoriaActual && estado.categoriaActual !== 'Todos') {
      params.append('categoria', estado.categoriaActual);
    }
    if (estado.busqueda.trim()) {
      params.append('busqueda', estado.busqueda.trim());
    }

    const url = `/api/productos?${params.toString()}`;
    const res = await fetch(url);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Error al obtener productos');
    }

    estado.productos = data;
    renderizarProductos(data);
    actualizarBadgesAdmin();

    countLabel.textContent = `${data.length} producto${data.length === 1 ? '' : 's'} disponible${data.length === 1 ? '' : 's'} en MongoDB Atlas`;

  } catch (error) {
    console.error('Error al cargar productos:', error);
    grid.innerHTML = '';
    emptyState.style.display = 'block';
    emptyState.querySelector('h3').textContent = 'Error al conectar con MongoDB';
    emptyState.querySelector('p').textContent = error.message;
    mostrarToast('No se pudieron cargar los productos: ' + error.message, 'error');
  }
}

function renderizarProductos(productos) {
  const grid = document.getElementById('products-grid');
  const emptyState = document.getElementById('empty-products');

  grid.innerHTML = '';

  if (!productos || productos.length === 0) {
    emptyState.style.display = 'block';
    return;
  }

  emptyState.style.display = 'none';

  productos.forEach(prod => {
    // Insignia de stock
    let badgeStockClase = 'stock-in';
    let badgeStockTexto = `${prod.stock} en stock`;
    let botonDeshabilitado = false;

    if (prod.stock <= 0) {
      badgeStockClase = 'stock-out';
      badgeStockTexto = 'Agotado';
      botonDeshabilitado = true;
    } else if (prod.stock <= 5) {
      badgeStockClase = 'stock-low';
      badgeStockTexto = `¡Últimas ${prod.stock} pzas!`;
    }

    const card = document.createElement('article');
    card.className = 'product-card';
    card.innerHTML = `
      <div class="card-image-wrap">
        <img src="${prod.imagen}" alt="${prod.nombre}" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=800&q=80'">
        <span class="badge-cat">${prod.categoria}</span>
        <span class="badge-stock ${badgeStockClase}">${badgeStockTexto}</span>
      </div>
      <div class="card-body">
        <h3 class="card-title" title="${prod.nombre}">${prod.nombre}</h3>
        <p class="card-desc">${prod.descripcion || 'Sin descripción disponible.'}</p>
        <div class="card-footer">
          <div class="price-box">
            <span class="price-label">Precio</span>
            <span class="price-amount">${formatearMoneda(prod.precio)}</span>
          </div>
          <button class="btn-add-cart" data-id="${prod._id}" ${botonDeshabilitado ? 'disabled' : ''}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <path d="M16 10a4 4 0 0 1-8 0"></path>
            </svg>
            <span>${botonDeshabilitado ? 'Agotado' : 'Agregar'}</span>
          </button>
        </div>
      </div>
    `;

    // Event listener para agregar al carrito
    const btnAdd = card.querySelector('.btn-add-cart');
    if (!botonDeshabilitado) {
      btnAdd.addEventListener('click', () => agregarAlCarrito(prod));
    }

    grid.appendChild(card);
  });
}

/* ==============================================================
   CARRITO DE COMPRAS Y PEDIDOS
   ============================================================== */
function guardarCarrito() {
  localStorage.setItem('techstore_cart', JSON.stringify(estado.carrito));
  actualizarContadorCarrito();
  renderizarCarrito();
}

function actualizarContadorCarrito() {
  const contador = document.getElementById('cart-counter');
  const totalItems = estado.carrito.reduce((sum, item) => sum + item.cantidad, 0);
  contador.textContent = totalItems;
  contador.style.transform = 'scale(1.25)';
  setTimeout(() => {
    contador.style.transform = 'scale(1)';
  }, 180);
}

function agregarAlCarrito(producto) {
  const itemExistente = estado.carrito.find(item => item.productoId === producto._id);

  if (itemExistente) {
    if (itemExistente.cantidad >= producto.stock) {
      mostrarToast(`No hay más existencias disponibles de "${producto.nombre}".`, 'warning');
      return;
    }
    itemExistente.cantidad += 1;
  } else {
    estado.carrito.push({
      productoId: producto._id,
      nombre: producto.nombre,
      precio: producto.precio,
      imagen: producto.imagen,
      stockMax: producto.stock,
      cantidad: 1
    });
  }

  guardarCarrito();
  mostrarToast(`"${producto.nombre}" agregado al carrito`, 'success');
}

function modificarCantidadCarrito(productoId, delta) {
  const item = estado.carrito.find(i => i.productoId === productoId);
  if (!item) return;

  const nuevaCantidad = item.cantidad + delta;

  if (nuevaCantidad <= 0) {
    eliminarDelCarrito(productoId);
    return;
  }

  if (nuevaCantidad > item.stockMax) {
    mostrarToast(`Límite de existencias alcanzado (${item.stockMax} disponibles).`, 'warning');
    return;
  }

  item.cantidad = nuevaCantidad;
  guardarCarrito();
}

function eliminarDelCarrito(productoId) {
  estado.carrito = estado.carrito.filter(i => i.productoId !== productoId);
  guardarCarrito();
  mostrarToast('Producto eliminado del carrito', 'warning');
}

function renderizarCarrito() {
  const listContainer = document.getElementById('cart-items-list');
  const emptyMsg = document.getElementById('cart-empty-message');
  const checkoutSection = document.getElementById('checkout-form-container');
  const footerSection = document.getElementById('cart-drawer-footer');
  const subtotalLabel = document.getElementById('cart-subtotal');
  const totalLabel = document.getElementById('cart-total');

  listContainer.innerHTML = '';

  if (estado.carrito.length === 0) {
    emptyMsg.style.display = 'block';
    checkoutSection.style.display = 'none';
    footerSection.style.display = 'none';
    return;
  }

  emptyMsg.style.display = 'none';
  checkoutSection.style.display = 'block';
  footerSection.style.display = 'block';

  let totalAcumulado = 0;

  estado.carrito.forEach(item => {
    const subtotalItem = item.precio * item.cantidad;
    totalAcumulado += subtotalItem;

    const itemEl = document.createElement('div');
    itemEl.className = 'cart-item';
    itemEl.innerHTML = `
      <img src="${item.imagen}" alt="${item.nombre}" class="cart-item-img" onerror="this.src='https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=800&q=80'">
      <div class="cart-item-info">
        <h4 class="cart-item-title">${item.nombre}</h4>
        <div class="cart-item-price">${formatearMoneda(item.precio)} c/u</div>
      </div>
      <div class="cart-item-controls">
        <button class="qty-btn btn-minus" data-id="${item.productoId}">−</button>
        <span class="qty-val">${item.cantidad}</span>
        <button class="qty-btn btn-plus" data-id="${item.productoId}">+</button>
      </div>
      <button class="btn-remove-item" data-id="${item.productoId}" title="Eliminar del carrito">✕</button>
    `;

    itemEl.querySelector('.btn-minus').addEventListener('click', () => modificarCantidadCarrito(item.productoId, -1));
    itemEl.querySelector('.btn-plus').addEventListener('click', () => modificarCantidadCarrito(item.productoId, 1));
    itemEl.querySelector('.btn-remove-item').addEventListener('click', () => eliminarDelCarrito(item.productoId));

    listContainer.appendChild(itemEl);
  });

  subtotalLabel.textContent = formatearMoneda(totalAcumulado);
  totalLabel.textContent = formatearMoneda(totalAcumulado);
}

// Enviar pedido y registrar en MongoDB Atlas
async function registrarPedido() {
  const nombre = document.getElementById('checkout-nombre').value.trim();
  const email = document.getElementById('checkout-email').value.trim();
  const telefono = document.getElementById('checkout-telefono').value.trim();
  const ciudad = document.getElementById('checkout-ciudad').value.trim();
  const direccion = document.getElementById('checkout-direccion').value.trim();

  if (!nombre || !email || !telefono || !direccion) {
    mostrarToast('Por favor completa todos los campos del formulario de envío.', 'warning');
    return;
  }

  if (estado.carrito.length === 0) {
    mostrarToast('Tu carrito está vacío.', 'warning');
    return;
  }

  const btnSubmit = document.getElementById('btn-submit-order');
  btnSubmit.disabled = true;
  btnSubmit.innerHTML = '<span>Procesando en MongoDB Atlas...</span>';

  try {
    const payload = {
      cliente: { nombre, email, telefono, ciudad, direccion },
      items: estado.carrito.map(item => ({
        productoId: item.productoId,
        cantidad: item.cantidad
      }))
    };

    const res = await fetch('/api/pedidos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'No se pudo registrar el pedido');
    }

    // Pedido registrado exitosamente
    mostrarToast('¡Pedido guardado con éxito en MongoDB Atlas!', 'success');

    // Vaciar carrito
    estado.carrito = [];
    guardarCarrito();
    cerrarCarrito();

    // Mostrar modal con folio
    document.getElementById('receipt-folio').textContent = data.pedido.folio;
    document.getElementById('receipt-cliente').textContent = `${data.pedido.cliente.nombre} (${data.pedido.cliente.email})`;
    document.getElementById('receipt-total').textContent = formatearMoneda(data.pedido.total);
    document.getElementById('order-success-modal').classList.add('active');

    // Recargar productos para reflejar el stock descontado
    await cargarProductos();
    if (estado.vistaActual === 'admin') {
      cargarPedidosAdmin();
      cargarClientesAdmin();
      cargarProductosAdmin();
    }

  } catch (error) {
    console.error('Error al registrar pedido:', error);
    mostrarToast('Error: ' + error.message, 'error');
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
        <polyline points="22 4 12 14.01 9 11.01"></polyline>
      </svg>
      <span>Confirmar Pedido y Guardar en Atlas</span>
    `;
  }
}

/* ==============================================================
   PANEL ADMINISTRATIVO: CRUD COMPLETO
   ============================================================== */

// 1. READ: Cargar Productos en la tabla de administración
async function cargarProductosAdmin() {
  const tbody = document.getElementById('admin-productos-tbody');
  tbody.innerHTML = `<tr><td colspan="5" class="text-center">Cargando productos de Atlas...</td></tr>`;

  try {
    const res = await fetch('/api/productos');
    const productos = await res.json();

    tbody.innerHTML = '';

    if (!productos || productos.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center">No hay productos en la base de datos.</td></tr>`;
      return;
    }

    productos.forEach(prod => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div class="table-prod-cell">
            <img src="${prod.imagen}" alt="${prod.nombre}" class="table-thumb" onerror="this.src='https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=800&q=80'">
            <div>
              <strong style="color: var(--text-main); font-size: 0.95rem;">${prod.nombre}</strong>
              <div style="font-size: 0.78rem; color: var(--text-dim); max-width: 380px;" class="text-truncate">${prod.descripcion || ''}</div>
            </div>
          </div>
        </td>
        <td><span class="badge-cat">${prod.categoria}</span></td>
        <td><strong style="color: var(--accent-primary);">${formatearMoneda(prod.precio)}</strong></td>
        <td>
          <span style="font-weight: 700; color: ${prod.stock > 5 ? 'var(--success)' : (prod.stock > 0 ? 'var(--warning)' : 'var(--danger)')};">
            ${prod.stock} un.
          </span>
        </td>
        <td>
          <div class="table-actions">
            <button class="btn-action btn-edit" data-id="${prod._id}">✏️ Editar</button>
            <button class="btn-action btn-delete" data-id="${prod._id}" data-nombre="${prod.nombre}">🗑️ Eliminar</button>
          </div>
        </td>
      `;

      // Eventos CRUD en tabla
      tr.querySelector('.btn-edit').addEventListener('click', () => abrirModalEditarProducto(prod));
      tr.querySelector('.btn-delete').addEventListener('click', () => eliminarProductoAdmin(prod._id, prod.nombre));

      tbody.appendChild(tr);
    });

  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="color: var(--danger);">Error: ${error.message}</td></tr>`;
  }
}

// 2. READ: Cargar Clientes en la tabla
async function cargarClientesAdmin() {
  const tbody = document.getElementById('admin-clientes-tbody');
  tbody.innerHTML = `<tr><td colspan="7" class="text-center">Cargando clientes de Atlas...</td></tr>`;

  try {
    const res = await fetch('/api/clientes');
    const clientes = await res.json();

    tbody.innerHTML = '';

    if (!clientes || clientes.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center">No hay clientes registrados aún. Se registrarán automáticamente al realizar una compra.</td></tr>`;
      return;
    }

    clientes.forEach(c => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${c.nombre}</strong></td>
        <td><code>${c.email}</code></td>
        <td>${c.telefono || '---'}</td>
        <td>${c.direccion ? `${c.direccion}, ${c.ciudad}` : (c.ciudad || '---')}</td>
        <td><span class="badge-cat">${c.totalCompras || 1} pedido(s)</span></td>
        <td><strong style="color: var(--accent-primary);">${formatearMoneda(c.montoAcumulado || 0)}</strong></td>
        <td><span style="font-size: 0.8rem; color: var(--text-dim);">${formatearFecha(c.ultimaCompra || c.registradoEn)}</span></td>
      `;
      tbody.appendChild(tr);
    });

  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center" style="color: var(--danger);">Error: ${error.message}</td></tr>`;
  }
}

// 3. READ: Cargar Pedidos en la tabla
async function cargarPedidosAdmin() {
  const tbody = document.getElementById('admin-pedidos-tbody');
  tbody.innerHTML = `<tr><td colspan="6" class="text-center">Cargando pedidos de Atlas...</td></tr>`;

  try {
    const res = await fetch('/api/pedidos');
    const pedidos = await res.json();

    tbody.innerHTML = '';

    if (!pedidos || pedidos.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center">No hay pedidos registrados en la base de datos. Realiza una compra en la tienda para verla aquí.</td></tr>`;
      return;
    }

    pedidos.forEach(p => {
      const listaItems = (p.items || []).map(i => `${i.cantidad}x ${i.nombre}`).join('<br>');

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong class="accent-text">${p.folio || p._id}</strong></td>
        <td><span style="font-size: 0.82rem; color: var(--text-dim);">${formatearFecha(p.fecha)}</span></td>
        <td>
          <strong>${p.cliente?.nombre || 'Cliente'}</strong>
          <div style="font-size: 0.78rem; color: var(--text-dim);">${p.cliente?.email || ''}</div>
        </td>
        <td><div style="font-size: 0.82rem; line-height: 1.4;">${listaItems}</div></td>
        <td><strong style="color: var(--accent-primary); font-size: 1.05rem;">${formatearMoneda(p.total)}</strong></td>
        <td><span class="badge-stock stock-in">${p.estado || 'Completado'}</span></td>
      `;
      tbody.appendChild(tr);
    });

  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="color: var(--danger);">Error: ${error.message}</td></tr>`;
  }
}

// Actualizar badges numéricos de las pestañas de administración
async function actualizarBadgesAdmin() {
  try {
    const [pRes, cRes, oRes] = await Promise.all([
      fetch('/api/productos'),
      fetch('/api/clientes'),
      fetch('/api/pedidos')
    ]);

    const prods = await pRes.json();
    const clis = await cRes.json();
    const ords = await oRes.json();

    document.getElementById('badge-total-productos').textContent = Array.isArray(prods) ? prods.length : 0;
    document.getElementById('badge-total-clientes').textContent = Array.isArray(clis) ? clis.length : 0;
    document.getElementById('badge-total-pedidos').textContent = Array.isArray(ords) ? ords.length : 0;
  } catch (e) {
    console.error('Error al actualizar badges:', e);
  }
}

// 4. CREATE & UPDATE: Guardar producto (Modal Form)
async function guardarProducto(e) {
  e.preventDefault();

  const id = document.getElementById('prod-id').value;
  const nombre = document.getElementById('prod-nombre').value.trim();
  const categoria = document.getElementById('prod-categoria').value;
  const precio = Number(document.getElementById('prod-precio').value);
  const stock = Number(document.getElementById('prod-stock').value);
  const imagen = document.getElementById('prod-imagen').value.trim();
  const descripcion = document.getElementById('prod-descripcion').value.trim();

  if (!nombre || isNaN(precio) || isNaN(stock) || !imagen) {
    mostrarToast('Por favor completa todos los campos requeridos.', 'warning');
    return;
  }

  const payload = { nombre, categoria, precio, stock, imagen, descripcion };
  const esEdicion = Boolean(id);

  const btnSave = document.getElementById('btn-save-product');
  btnSave.disabled = true;
  btnSave.textContent = 'Guardando en Atlas...';

  try {
    const url = esEdicion ? `/api/productos/${id}` : '/api/productos';
    const metodo = esEdicion ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Error al guardar el producto');
    }

    mostrarToast(
      esEdicion ? 'Producto actualizado en MongoDB Atlas' : '¡Nuevo producto guardado en MongoDB Atlas!',
      'success'
    );

    cerrarModalProducto();
    await cargarProductosAdmin();
    await cargarProductos();
    await actualizarBadgesAdmin();

  } catch (error) {
    mostrarToast('Error al guardar: ' + error.message, 'error');
  } finally {
    btnSave.disabled = false;
    btnSave.textContent = 'Guardar en MongoDB Atlas';
  }
}

// 5. DELETE: Eliminar producto
async function eliminarProductoAdmin(id, nombre) {
  const confirmacion = confirm(`¿Estás seguro de eliminar "${nombre}" de la base de datos de MongoDB Atlas?\nEsta acción no se puede deshacer.`);
  if (!confirmacion) return;

  try {
    const res = await fetch(`/api/productos/${id}`, {
      method: 'DELETE'
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'No se pudo eliminar');
    }

    mostrarToast(`"${nombre}" eliminado de MongoDB Atlas`, 'warning');
    await cargarProductosAdmin();
    await cargarProductos();
    await actualizarBadgesAdmin();

  } catch (error) {
    mostrarToast('Error al eliminar: ' + error.message, 'error');
  }
}

// 6. Resetear catálogo semilla
async function resetearCatalogo() {
  const confirmacion = confirm('¿Deseas restaurar el catálogo completo de 12 productos tecnológicos iniciales en MongoDB Atlas?');
  if (!confirmacion) return;

  try {
    mostrarToast('Restaurando catálogo en MongoDB Atlas...', 'warning');
    const res = await fetch('/api/seed', { method: 'POST' });
    const data = await res.json();

    if (!res.ok) throw new Error(data.error);

    mostrarToast('¡Catálogo tecnológico restablecido con éxito!', 'success');
    await cargarProductos();
    await cargarProductosAdmin();
    await actualizarBadgesAdmin();
  } catch (e) {
    mostrarToast('Error: ' + e.message, 'error');
  }
}

/* ==============================================================
   CONTROL DE MODALES Y DRAWERS
   ============================================================== */
function abrirModalCrearProducto() {
  document.getElementById('product-modal-title').textContent = 'Registrar Nuevo Producto';
  document.getElementById('prod-id').value = '';
  document.getElementById('product-form').reset();
  document.getElementById('product-modal').classList.add('active');
}

function abrirModalEditarProducto(prod) {
  document.getElementById('product-modal-title').textContent = 'Editar Producto en Atlas';
  document.getElementById('prod-id').value = prod._id;
  document.getElementById('prod-nombre').value = prod.nombre;
  document.getElementById('prod-categoria').value = prod.categoria;
  document.getElementById('prod-precio').value = prod.precio;
  document.getElementById('prod-stock').value = prod.stock;
  document.getElementById('prod-imagen').value = prod.imagen;
  document.getElementById('prod-descripcion').value = prod.descripcion || '';
  document.getElementById('product-modal').classList.add('active');
}

function cerrarModalProducto() {
  document.getElementById('product-modal').classList.remove('active');
}

function abrirCarrito() {
  document.getElementById('cart-drawer').classList.add('active');
  document.getElementById('cart-drawer-overlay').classList.add('active');
  renderizarCarrito();
}

function cerrarCarrito() {
  document.getElementById('cart-drawer').classList.remove('active');
  document.getElementById('cart-drawer-overlay').classList.remove('active');
}

/* ==============================================================
   CONMUTACIÓN DE VISTAS (TIENDA VS PANEL ADMIN)
   ============================================================== */
function cambiarVista(vista) {
  estado.vistaActual = vista;
  const storeView = document.getElementById('store-view');
  const adminView = document.getElementById('admin-view');
  const btnStore = document.getElementById('btn-view-store');
  const btnAdmin = document.getElementById('btn-view-admin');

  if (vista === 'admin') {
    storeView.style.display = 'none';
    adminView.style.display = 'block';
    btnStore.classList.remove('active');
    btnAdmin.classList.add('active');

    // Cargar datos administrativos
    cargarProductosAdmin();
    cargarClientesAdmin();
    cargarPedidosAdmin();
    actualizarBadgesAdmin();
  } else {
    adminView.style.display = 'none';
    storeView.style.display = 'block';
    btnAdmin.classList.remove('active');
    btnStore.classList.add('active');
    cargarProductos();
  }
}

function cambiarTabAdmin(tabId) {
  document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.remove('active'));

  const tabBtn = document.querySelector(`.admin-tab[data-tab="${tabId}"]`);
  const tabContent = document.getElementById(tabId);

  if (tabBtn) tabBtn.classList.add('active');
  if (tabContent) tabContent.classList.add('active');

  if (tabId === 'tab-productos') cargarProductosAdmin();
  if (tabId === 'tab-clientes') cargarClientesAdmin();
  if (tabId === 'tab-pedidos') cargarPedidosAdmin();
}

/* ==============================================================
   INICIALIZACIÓN Y EVENT LISTENERS
   ============================================================== */
document.addEventListener('DOMContentLoaded', () => {
  // 1. Verificación inicial de conexión Atlas
  verificarEstadoMongo();
  setInterval(verificarEstadoMongo, 30000); // Polling suave cada 30 segundos

  // Botón de reintento de conexión
  const btnReconnect = document.getElementById('btn-reconnect-atlas');
  if (btnReconnect) {
    btnReconnect.addEventListener('click', reintentarConexionAtlas);
  }

  // 2. Cargar catálogo inicial
  cargarProductos();
  actualizarContadorCarrito();

  // 3. Conmutador de vistas
  document.getElementById('btn-view-store').addEventListener('click', () => cambiarVista('store'));
  document.getElementById('btn-view-admin').addEventListener('click', () => cambiarVista('admin'));

  // 4. Conmutador de pestañas de Administración
  document.querySelectorAll('.admin-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      cambiarTabAdmin(tabId);
    });
  });

  // 5. Botones de Carrito
  document.getElementById('btn-open-cart').addEventListener('click', abrirCarrito);
  document.getElementById('btn-close-cart').addEventListener('click', cerrarCarrito);
  document.getElementById('cart-drawer-overlay').addEventListener('click', cerrarCarrito);
  document.getElementById('btn-submit-order').addEventListener('click', registrarPedido);

  // 6. Modal de éxito de pedido
  document.getElementById('btn-close-order-success').addEventListener('click', () => {
    document.getElementById('order-success-modal').classList.remove('active');
  });

  // 7. Modales de Administración (CRUD Productos)
  document.getElementById('btn-open-create-modal').addEventListener('click', abrirModalCrearProducto);
  document.getElementById('btn-close-product-modal').addEventListener('click', cerrarModalProducto);
  document.getElementById('btn-cancel-product-modal').addEventListener('click', cerrarModalProducto);
  document.getElementById('product-form').addEventListener('submit', guardarProducto);
  document.getElementById('btn-seed-catalog').addEventListener('click', resetearCatalogo);

  // 8. Búsqueda con Debounce
  const inputSearch = document.getElementById('input-search');
  const btnClearSearch = document.getElementById('btn-clear-search');
  let timeoutBusqueda;

  inputSearch.addEventListener('input', (e) => {
    const val = e.target.value;
    btnClearSearch.style.display = val.length > 0 ? 'block' : 'none';

    clearTimeout(timeoutBusqueda);
    timeoutBusqueda = setTimeout(() => {
      estado.busqueda = val;
      cargarProductos();
    }, 280);
  });

  btnClearSearch.addEventListener('click', () => {
    inputSearch.value = '';
    btnClearSearch.style.display = 'none';
    estado.busqueda = '';
    cargarProductos();
  });

  // 9. Filtro de Categorías
  const catPills = document.querySelectorAll('.cat-pill');
  catPills.forEach(pill => {
    pill.addEventListener('click', () => {
      catPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      estado.categoriaActual = pill.getAttribute('data-category');
      document.getElementById('catalog-title').textContent = 
        estado.categoriaActual === 'Todos' ? 'Catálogo Completo' : `Categoría: ${estado.categoriaActual}`;
      cargarProductos();
    });
  });

  // 10. Botones de refrescar y resetear filtros
  document.getElementById('btn-refresh-products').addEventListener('click', () => {
    mostrarToast('Sincronizando con MongoDB Atlas...', 'warning');
    cargarProductos();
    verificarEstadoMongo();
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    estado.busqueda = '';
    estado.categoriaActual = 'Todos';
    inputSearch.value = '';
    btnClearSearch.style.display = 'none';
    catPills.forEach(p => p.classList.toggle('active', p.getAttribute('data-category') === 'Todos'));
    document.getElementById('catalog-title').textContent = 'Catálogo Completo';
    cargarProductos();
  });
});

