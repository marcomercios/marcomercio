/**
 * js/cart.js
 * Cerebro del Carrito de Compras, Catálogo Dinámico y Filtros por Categoría
 */

import { supabase } from './supabase.js';
import { showToast, observeReveal } from './ui.js';

const WHATSAPP_NUMBER = "523411057485";

let products = [];
let cart = [];
let favorites = loadFavorites();
let currentCategory = 'featured';
let searchTerm = '';
let sortMode = 'default';

// Elementos del DOM
const productsGrid = document.getElementById('products-grid');
const catalogNotice = document.getElementById('catalog-notice');
const cartModal = document.getElementById('cart-modal');
const cartToggleBtn = document.getElementById('cart-toggle-btn');
const closeCartBtn = document.getElementById('close-cart-btn');
const cartItemsContainer = document.getElementById('cart-items-container');
const cartTotalPrice = document.getElementById('cart-total-price');
const cartCounter = document.getElementById('cart-counter');
const checkoutWhatsappBtn = document.getElementById('checkout-whatsapp-btn');
const filterBtns = document.querySelectorAll('.filter-btn');
const categoryCards = document.querySelectorAll('.category-card');
const searchInput = document.getElementById('search-input');
const sortSelect = document.getElementById('sort-select');
const qvModal = document.getElementById('qv-modal');

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  loadCartFromStorage();

  try {
    showSkeletons();
    await loadProducts();
    cart = cart
      .map(item => {
        const currentProduct = products.find(product => product.sku === item.sku);
        return currentProduct ? { ...currentProduct, quantity: item.quantity } : null;
      })
      .filter(Boolean);
    saveCartToStorage();
    renderProducts('featured');
    updateCartUI();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    showCatalogError(`No se pudo cargar el catálogo: ${message}`);
  }
});

async function loadProducts() {
  const query = supabase
    .from('products')
    .select('id, sku, name, description, image_description, category, price, image, images, image_descriptions, status')
    .order('created_at', { ascending: true });

  let { data, error } = await query;
  let compatibilityMessage = '';

  if (error && isMissingCatalogColumns(error)) {
    ({ data, error } = await supabase
      .from('products')
      .select('id, sku, name, description, category, price, image, images, status')
      .order('created_at', { ascending: true }));
    compatibilityMessage = 'Algunas descripciones de fotos no están disponibles. Ejecuta supabase-catalog-migration.sql para activarlas.';

    if (error && isMissingCatalogColumns(error)) {
      ({ data, error } = await supabase
        .from('products')
        .select('id, sku, name, category, price, image, status')
        .order('created_at', { ascending: true }));
      compatibilityMessage = 'El catálogo se muestra en modo compatible. Ejecuta supabase-catalog-migration.sql para habilitar descripciones y fotos adicionales.';
    }
  }

  if (error) throw error;
  if (!data) throw new Error('Supabase devolvió una respuesta vacía.');
  if (catalogNotice) {
    catalogNotice.textContent = compatibilityMessage;
    catalogNotice.hidden = !compatibilityMessage;
  }
  products = data.map(product => ({
    ...product,
    description: product.description || '',
    image_description: product.image_description || '',
    images: Array.isArray(product.images) ? product.images : [],
    image_descriptions: Array.isArray(product.image_descriptions) ? product.image_descriptions : []
  }));
}

function isMissingCatalogColumns(error) {
  return error.code === '42703' || /description|images/i.test(error.message);
}

function showCatalogError(message) {
  if (!productsGrid) return;
  const notice = document.createElement('p');
  notice.style.cssText = 'grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 3rem 0;';
  notice.textContent = message;
  productsGrid.replaceChildren(notice);
}

function renderProducts(categoryFilter = currentCategory) {
  currentCategory = categoryFilter;
  if (!productsGrid) return;
  filterBtns.forEach(button => {
    button.classList.toggle('active', button.dataset.category === categoryFilter);
  });
  document.getElementById('products-heading').textContent = categoryFilter === 'featured'
    ? 'PRODUCTOS DESTACADOS'
    : categoryFilter === 'favorites'
      ? 'MIS FAVORITOS'
    : categoryFilter === 'all'
      ? 'TODOS LOS PRODUCTOS'
      : `COLECCIÓN: ${categoryFilter.toLocaleUpperCase('es-MX')}`;
  productsGrid.innerHTML = '';

  let filtered;
  if (categoryFilter === 'featured' && !searchTerm) {
    const featuredByCategory = new Map();
    products.forEach(product => featuredByCategory.set(product.category, product));
    filtered = Array.from(featuredByCategory.values());
  } else {
    filtered = (categoryFilter === 'all' || categoryFilter === 'featured')
      ? products
      : categoryFilter === 'favorites'
        ? products.filter(product => favorites.includes(product.sku))
        : products.filter(product => product.category === categoryFilter);
  }

  // Buscador y orden por precio
  const term = searchTerm.trim().toLocaleLowerCase('es-MX');
  if (term) {
    filtered = filtered.filter(product =>
      `${product.name} ${product.category} ${product.sku} ${product.description}`.toLocaleLowerCase('es-MX').includes(term));
  }
  if (sortMode !== 'default') {
    filtered = [...filtered].sort((a, b) =>
      sortMode === 'price-asc' ? Number(a.price) - Number(b.price) : Number(b.price) - Number(a.price));
  }

  if (filtered.length === 0) {
    const notice = document.createElement('p');
    notice.style.cssText = 'grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 3rem 0;';
    notice.textContent = 'No hay productos disponibles en esta categoría por el momento.';
    productsGrid.appendChild(notice);
    return;
  }

  filtered.forEach(product => {
    const isAvailable = product.status === 'Disponible';
    const gallery = getProductImages(product);
    const card = document.createElement('div');
    card.className = 'card';

    const imageContainer = document.createElement('div');
    const image = document.createElement('img');
    const content = document.createElement('div');
    const details = document.createElement('div');
    const status = document.createElement('span');
    const sku = document.createElement('small');
    const name = document.createElement('h3');
    const description = document.createElement('p');
    const imageCaption = document.createElement('p');
    const price = document.createElement('p');
    const addButton = document.createElement('button');

    imageContainer.className = 'card-img-placeholder';
    image.className = 'product-main-image';
    image.src = gallery[0]?.url || product.image;
    image.alt = gallery[0]?.description
      ? `${product.name}: ${gallery[0].description}`
      : product.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    content.className = 'card-content';
    details.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;';
    status.className = `stock-badge ${isAvailable ? 'disponible' : 'agotado'}`;
    status.textContent = product.status;
    sku.style.cssText = 'color: var(--text-muted); font-size: 0.75rem;';
    sku.textContent = `SKU: ${product.sku}`;
    name.textContent = product.name;
    description.className = 'product-description';
    description.textContent = product.description || '';
    imageCaption.className = 'product-image-caption';
    imageCaption.textContent = gallery[0]?.description || '';
    imageCaption.hidden = !gallery[0]?.description;
    price.style.cssText = 'color: var(--accent-gold); font-size: 1.2rem; font-weight: 800; margin-bottom: 1rem;';
    price.textContent = `$${Number(product.price).toFixed(2)} MXN`;
    addButton.type = 'button';
    addButton.className = 'btn-primary add-to-cart-btn';
    addButton.style.cssText = 'width: 100%; padding: 0.6rem;';
    addButton.dataset.sku = product.sku;
    addButton.disabled = !isAvailable;
    if (!isAvailable) addButton.style.cssText += 'opacity: 0.5; cursor: not-allowed;';
    addButton.textContent = isAvailable ? 'Añadir al Carrito' : 'Agotado';

    details.append(status, sku);
    content.append(details, name);
    if (product.description) content.appendChild(description);
    content.append(price, addButton);
    imageContainer.appendChild(image);
    imageContainer.append(createFavButton(product.sku), createQuickViewButton(product.sku));

    if (gallery.length > 1) {
      const thumbnails = document.createElement('div');
      thumbnails.className = 'product-image-thumbnails';

      gallery.forEach((photo, index) => {
        const thumbnail = document.createElement('button');
        const thumbnailImage = document.createElement('img');
        thumbnail.type = 'button';
        thumbnail.className = 'product-image-thumb';
        thumbnail.dataset.sku = product.sku;
        thumbnail.dataset.imageIndex = String(index);
        thumbnail.setAttribute('aria-label', `Ver foto ${index + 1} de ${product.name}${photo.description ? `: ${photo.description}` : ''}`);
        thumbnail.setAttribute('aria-pressed', String(index === 0));
        thumbnailImage.src = photo.url;
        thumbnailImage.alt = '';
        thumbnailImage.loading = 'lazy';
        thumbnail.appendChild(thumbnailImage);
        thumbnails.appendChild(thumbnail);
      });

      card.append(imageContainer, imageCaption, thumbnails, content);
    } else {
      card.append(imageContainer, imageCaption, content);
    }
    productsGrid.appendChild(card);
    observeReveal([card]);
  });
}

// ---- Esqueletos de carga ----
function showSkeletons(count = 4) {
  if (!productsGrid) return;
  const cards = Array.from({ length: count }, () => {
    const card = document.createElement('div');
    card.className = 'card skeleton-card';
    card.innerHTML = '<div class="sk sk-img"></div><div class="card-content"><div class="sk sk-line"></div><div class="sk sk-line short"></div><div class="sk sk-line"></div></div>';
    return card;
  });
  productsGrid.replaceChildren(...cards);
}

// ---- Favoritos (guardados en el navegador) ----
function loadFavorites() {
  try {
    return JSON.parse(localStorage.getItem('marcomercios_favs')) || [];
  } catch {
    return [];
  }
}

function createFavButton(sku) {
  const button = document.createElement('button');
  const active = favorites.includes(sku);
  button.type = 'button';
  button.className = 'fav-btn';
  button.dataset.sku = sku;
  button.textContent = active ? '♥' : '♡';
  button.setAttribute('aria-pressed', String(active));
  button.setAttribute('aria-label', 'Guardar en favoritos');
  return button;
}

function toggleFavorite(sku, button) {
  favorites = favorites.includes(sku) ? favorites.filter(item => item !== sku) : [...favorites, sku];
  localStorage.setItem('marcomercios_favs', JSON.stringify(favorites));
  if (currentCategory === 'favorites') return renderProducts();
  const active = favorites.includes(sku);
  button.textContent = active ? '♥' : '♡';
  button.setAttribute('aria-pressed', String(active));
}

// ---- Vista rápida ----
function createQuickViewButton(sku) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quick-view-btn';
  button.dataset.sku = sku;
  button.textContent = 'Vista rápida';
  return button;
}

function openQuickView(sku) {
  const product = products.find(item => item.sku === sku);
  if (!product || !qvModal) return;

  const isAvailable = product.status === 'Disponible';
  const image = document.createElement('img');
  const info = document.createElement('div');
  const category = document.createElement('span');
  const name = document.createElement('h3');
  const price = document.createElement('p');
  const imageCaption = document.createElement('p');
  const description = document.createElement('p');
  const addButton = document.createElement('button');

  const gallery = getProductImages(product);
  image.src = gallery[0]?.url || product.image;
  image.alt = product.name;
  info.className = 'qv-info';
  category.className = 'qv-cat';
  category.textContent = product.category;
  name.id = 'qv-name';
  name.textContent = product.name;
  price.className = 'qv-price';
  price.textContent = `$${Number(product.price).toFixed(2)} MXN`;
  imageCaption.className = 'product-image-caption';
  imageCaption.textContent = gallery[0]?.description || '';
  description.textContent = product.description || '';
  addButton.type = 'button';
  addButton.className = 'btn-primary';
  addButton.disabled = !isAvailable;
  addButton.textContent = isAvailable ? 'Añadir al carrito' : 'Agotado';
  addButton.addEventListener('click', () => {
    addToCart(sku);
    closeQuickView();
  });

  info.append(category, name, price);
  if (gallery[0]?.description) info.appendChild(imageCaption);
  if (product.description) info.appendChild(description);
  info.appendChild(addButton);
  qvModal.querySelector('.qv-body').replaceChildren(image, info);
  qvModal.classList.add('open');
}

function closeQuickView() {
  if (qvModal) qvModal.classList.remove('open');
}

function getProductImages(product) {
  const images = [
    { url: product.image, description: product.image_description || '' },
    ...(product.images || []).map((path, index) => ({
      url: path.startsWith('http')
        ? path
        : supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl,
      description: product.image_descriptions?.[index] || ''
    }))
  ].filter(photo => photo.url);

  return images.reduce((unique, photo) => {
    const existing = unique.find(item => item.url === photo.url);
    if (existing) {
      if (!existing.description) existing.description = photo.description;
    } else {
      unique.push(photo);
    }
    return unique;
  }, []);
}

function setupEventListeners() {
  // Filtros de botones tradicionales
  filterBtns.forEach(btn => {
    btn.addEventListener('click', (event) => {
      renderProducts(event.currentTarget.dataset.category);
    });
  });

  // Clic en las tarjetas visuales de categorías superiores
  categoryCards.forEach(card => {
    card.addEventListener('click', () => {
      const selectedCat = card.dataset.category;
      
      // Renderizar y hacer scroll suave hacia la sección del catálogo
      renderProducts(selectedCat);
      document.getElementById('productos').scrollIntoView({ behavior: 'smooth' });
    });
  });

  // Agregar al carrito
  if (productsGrid) {
    productsGrid.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;

      const favButton = event.target.closest('.fav-btn');
      if (favButton) {
        toggleFavorite(favButton.dataset.sku, favButton);
        return;
      }

      const quickButton = event.target.closest('.quick-view-btn');
      if (quickButton) {
        openQuickView(quickButton.dataset.sku);
        return;
      }

      const thumbnail = event.target.closest('.product-image-thumb');
      if (thumbnail) {
        const product = products.find(item => item.sku === thumbnail.dataset.sku);
        const card = thumbnail.closest('.card');
        const mainImage = card?.querySelector('.product-main-image');
        const imageIndex = Number(thumbnail.dataset.imageIndex);
        const photo = product && getProductImages(product)[imageIndex];

        if (mainImage instanceof HTMLImageElement && photo) {
          mainImage.src = photo.url;
          mainImage.alt = photo.description
            ? `${product.name}: ${photo.description}`
            : product.name;
          const caption = card.querySelector('.product-image-caption');
          if (caption instanceof HTMLElement) {
            caption.textContent = photo.description;
            caption.hidden = !photo.description;
          }
          card.querySelectorAll('.product-image-thumb').forEach(button => {
            button.setAttribute('aria-pressed', String(button === thumbnail));
          });
        }
        return;
      }

      const button = event.target.closest('.add-to-cart-btn');
      if (button) {
        const sku = button.dataset.sku;
        addToCart(sku);
      }
    });
  }

  if (cartToggleBtn) cartToggleBtn.addEventListener('click', () => cartModal.classList.add('open'));
  if (closeCartBtn) closeCartBtn.addEventListener('click', () => cartModal.classList.remove('open'));
  if (checkoutWhatsappBtn) checkoutWhatsappBtn.addEventListener('click', processWhatsappOrder);

  // Buscador (con una pequeña pausa para no renderizar en cada tecla) y orden
  let searchTimer;
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchTerm = searchInput.value;
        renderProducts();
      }, 250);
    });
  }
  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      sortMode = sortSelect.value;
      renderProducts();
    });
  }

  // Cerrar vista rápida y carrito
  if (qvModal) {
    qvModal.addEventListener('click', (event) => {
      if (event.target === qvModal || event.target.closest('#qv-close')) closeQuickView();
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeQuickView();
    if (cartModal) cartModal.classList.remove('open');
  });
}

function addToCart(sku) {
  const product = products.find(p => p.sku === sku);
  if (!product || product.status !== 'Disponible') return;

  const existingItem = cart.find(item => item.sku === sku);
  if (existingItem) {
    existingItem.quantity += 1;
  } else {
    cart.push({ ...product, quantity: 1 });
  }

  saveCartToStorage();
  updateCartUI();
  showToast(`${product.name} añadido al carrito`, {
    actionLabel: 'Ver carrito',
    onAction: () => cartModal.classList.add('open')
  });
  cartCounter.classList.remove('bump');
  void cartCounter.offsetWidth; // reinicia la animación
  cartCounter.classList.add('bump');
}

window.changeQuantity = function(sku, delta) {
  const item = cart.find(i => i.sku === sku);
  if (!item) return;

  item.quantity += delta;
  if (item.quantity <= 0) {
    cart = cart.filter(i => i.sku !== sku);
  }

  saveCartToStorage();
  updateCartUI();
}

function updateCartUI() {
  if (!cartItemsContainer) return;
  cartItemsContainer.innerHTML = '';

  let total = 0;
  let count = 0;

  if (cart.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.style.cssText = 'text-align: center; color: var(--text-muted); margin-top: 2rem;';
    emptyMessage.textContent = 'Tu carrito está vacío.';
    cartItemsContainer.appendChild(emptyMessage);
  } else {
    cart.forEach(item => {
      const itemTotal = item.price * item.quantity;
      total += itemTotal;
      count += item.quantity;

      const itemEl = document.createElement('div');
      itemEl.className = 'cart-item';
      const image = document.createElement('img');
      const details = document.createElement('div');
      const name = document.createElement('h4');
      const price = document.createElement('p');
      const quantityControls = document.createElement('div');
      const decreaseButton = createQuantityButton(item.sku, -1, '-');
      const quantity = document.createElement('span');
      const increaseButton = createQuantityButton(item.sku, 1, '+');
      const removeButton = createQuantityButton(item.sku, -item.quantity, '🗑️');

      image.src = item.image;
      image.alt = item.name;
      details.className = 'cart-item-details';
      name.textContent = item.name;
      price.textContent = `$${Number(item.price).toFixed(2)} MXN`;
      quantityControls.className = 'cart-item-qty';
      quantity.textContent = item.quantity;
      removeButton.style.cssText = 'background:none; border:none; color: #ff4d4d; cursor:pointer;';
      quantityControls.append(decreaseButton, quantity, increaseButton);
      details.append(name, price, quantityControls);
      itemEl.append(image, details, removeButton);
      cartItemsContainer.appendChild(itemEl);
    });
  }

  function createQuantityButton(sku, delta, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'qty-btn';
    button.textContent = label;
    button.addEventListener('click', () => changeQuantity(sku, delta));
    return button;
  }

  cartTotalPrice.textContent = `$${total.toFixed(2)} MXN`;
  cartCounter.textContent = count;
}

function saveCartToStorage() {
  localStorage.setItem('marcomercios_cart', JSON.stringify(cart));
}

function loadCartFromStorage() {
  const stored = localStorage.getItem('marcomercios_cart');
  if (!stored) return;

  try {
    const savedCart = JSON.parse(stored);
    if (!Array.isArray(savedCart)) throw new Error('El carrito guardado no es válido.');
    cart = savedCart.filter(item =>
      item && typeof item.sku === 'string' && Number.isInteger(item.quantity) && item.quantity > 0);
    if (cart.length !== savedCart.length) {
      showToast('Se omitieron artículos inválidos del carrito guardado.');
    }
  } catch {
    cart = [];
    showToast('No se pudo restaurar el carrito guardado; se inició uno nuevo.');
  }
}

function processWhatsappOrder() {
  if (cart.length === 0) {
    alert("Agrega productos al carrito antes de realizar el pedido.");
    return;
  }

  let message = "👋 *Hola Marcomercios! Me gustaría realizar el siguiente pedido:*\n\n";
  let grandTotal = 0;

  cart.forEach((item, index) => {
    const subtotal = item.price * item.quantity;
    grandTotal += subtotal;
    message += `*${index + 1}. ${item.name}*\n`;
    message += `   • SKU: \`${item.sku}\`\n`;
    message += `   • Cantidad: ${item.quantity}\n`;
    message += `   • Precio U.: $${Number(item.price).toFixed(2)} MXN\n`;
    message += `   • Subtotal: $${subtotal.toFixed(2)} MXN\n\n`;
  });

  message += `💰 *TOTAL DEL PEDIDO: $${grandTotal.toFixed(2)} MXN*\n\n`;
  message += "Quedo a la espera para confirmar existencias y coordinar el pago/envío. ¡Gracias!";

  const encodedMessage = encodeURIComponent(message);
  const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodedMessage}`;
  
  window.open(whatsappUrl, '_blank');
}