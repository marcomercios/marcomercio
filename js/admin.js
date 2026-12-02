import { supabase } from './supabase.js';

const loginSection = document.getElementById('login-section');
const crudSection = document.getElementById('crud-section');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const adminError = document.getElementById('admin-error');
const logoutBtn = document.getElementById('logout-btn');

const productForm = document.getElementById('product-form');
const productIdInput = document.getElementById('product-id');
const pSkuInput = document.getElementById('p-sku');
const pNameInput = document.getElementById('p-name');
const pDescriptionInput = document.getElementById('p-description');
const pCategoryInput = document.getElementById('p-category');
const pPriceInput = document.getElementById('p-price');
const pImageInput = document.getElementById('p-image');
const pImageDescriptionInput = document.getElementById('p-image-description');
const pImagesInput = document.getElementById('p-images');
const existingImageDescriptions = document.getElementById('existing-image-descriptions');
const newImageDescriptions = document.getElementById('new-image-descriptions');
const pStatusInput = document.getElementById('p-status');
const formSubmitBtn = document.getElementById('form-submit-btn');
const cancelEditBtn = document.getElementById('cancel-edit-btn');
const adminTableBody = document.getElementById('admin-table-body');

let productsList = [];

document.addEventListener('DOMContentLoaded', initializeAdmin);

async function initializeAdmin() {
  setupAdminListeners();

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    showLoginError(`No se pudo verificar la sesión: ${error.message}`);
    return;
  }

  setAdminVisibility(Boolean(data.session));
  if (data.session) {
    await loadAdminProducts();
  }
}

function setAdminVisibility(isAuthenticated) {
  loginSection.style.display = isAuthenticated ? 'none' : 'block';
  crudSection.style.display = isAuthenticated ? 'block' : 'none';
  logoutBtn.style.display = isAuthenticated ? 'inline-block' : 'none';
}

function setupAdminListeners() {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showLoginError('');

    const email = document.getElementById('admin-user').value.trim();
    const password = document.getElementById('admin-password').value;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      showLoginError(`No se pudo iniciar sesión: ${error.message}`);
      return;
    }

    document.getElementById('admin-password').value = '';
    setAdminVisibility(Boolean(data.session));
    await loadAdminProducts();
  });

  logoutBtn.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      showAdminError(`No se pudo cerrar sesión: ${error.message}`);
      return;
    }

    productsList = [];
    renderAdminTable();
    showAdminError('');
    setAdminVisibility(false);
  });

  productForm.addEventListener('submit', handleFormSubmit);
  cancelEditBtn.addEventListener('click', resetForm);
  pImagesInput.addEventListener('change', renderNewImageDescriptionFields);

  adminTableBody.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    if (button.dataset.action === 'edit') {
      editProduct(button.dataset.id);
    } else if (button.dataset.action === 'delete') {
      deleteProduct(button.dataset.id);
    }
  });
}

async function loadAdminProducts() {
  let { data, error } = await supabase
    .from('products')
    .select('id, sku, name, description, image_description, category, price, image, images, image_descriptions, status')
    .order('created_at', { ascending: true });

  if (error) {
    const migrationMissing = error.code === '42703' || /description|images/i.test(error.message);
    showAdminError(migrationMissing
      ? 'Faltan columnas para descripciones y fotos. Ejecuta supabase-catalog-migration.sql en Supabase y vuelve a cargar esta página.'
      : `No se pudo cargar el catálogo: ${error.message}`);
    return;
  }

  productsList = (data || []).map((product) => ({
    ...product,
    description: product.description || '',
    image_description: product.image_description || '',
    images: Array.isArray(product.images) ? product.images : [],
    image_descriptions: Array.isArray(product.image_descriptions) ? product.image_descriptions : []
  }));
  showAdminError('');
  renderAdminTable();
}

function renderAdminTable() {
  adminTableBody.replaceChildren();

  productsList.forEach((product) => {
    const row = document.createElement('tr');
    const skuCell = document.createElement('td');
    const imageCell = document.createElement('td');
    const nameCell = document.createElement('td');
    const categoryCell = document.createElement('td');
    const priceCell = document.createElement('td');
    const statusCell = document.createElement('td');
    const actionsCell = document.createElement('td');
    const sku = document.createElement('strong');
    const image = document.createElement('img');
    const status = document.createElement('span');

    sku.textContent = product.sku;
    image.src = product.image;
    image.alt = product.name;
    image.style.cssText = 'width: 40px; height: 40px; object-fit: cover; border-radius: 4px;';
    nameCell.textContent = product.name;
    categoryCell.textContent = product.category;
    priceCell.textContent = `$${Number(product.price).toFixed(2)} MXN`;
    status.className = `stock-badge ${product.status === 'Disponible' ? 'disponible' : 'agotado'}`;
    status.textContent = product.status;

    skuCell.appendChild(sku);
    imageCell.appendChild(image);
    statusCell.appendChild(status);
    actionsCell.append(
      createActionButton('Editar', 'edit', product.id, 'btn-primary'),
      createActionButton('Eliminar', 'delete', product.id, 'btn-danger')
    );
    row.append(skuCell, imageCell, nameCell, categoryCell, priceCell, statusCell, actionsCell);
    adminTableBody.appendChild(row);
  });
}

function createActionButton(label, action, id, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.dataset.action = action;
  button.dataset.id = id;
  button.style.cssText = 'padding: 0.3rem 0.6rem; font-size: 0.8rem; margin-right: 0.4rem;';
  return button;
}

async function handleFormSubmit(event) {
  event.preventDefault();
  showAdminError('');

  const id = productIdInput.value;
  const existingProduct = productsList.find((item) => item.id === id);
  const sku = pSkuInput.value.trim();
  const files = Array.from(pImagesInput.files || []);
  const uploadedPaths = [];
  formSubmitBtn.disabled = true;

  try {
    const uploadedUrls = await uploadProductImages(files, sku, uploadedPaths);
    const image = pImageInput.value.trim() || uploadedUrls[0] || existingProduct?.image;
    const addedDescriptions = Array.from(
      newImageDescriptions.querySelectorAll('[data-new-image-description]'),
      input => input.value.trim()
    );
    const firstUploadIsPrimary = !pImageInput.value.trim() && !existingProduct?.image && uploadedUrls.length > 0;

    if (!image) {
      throw new Error('Agrega una URL de imagen principal o sube al menos una foto.');
    }

    const product = {
      sku,
      name: pNameInput.value.trim(),
      description: pDescriptionInput.value.trim(),
      image_description: pImageDescriptionInput.value.trim() || (firstUploadIsPrimary ? addedDescriptions[0] : ''),
      category: pCategoryInput.value,
      price: Number(pPriceInput.value),
      image,
      images: [...new Set([...(existingProduct?.images || []), ...uploadedPaths])],
      image_descriptions: [
        ...(existingProduct?.images || []).map((path, index) => {
          if (isPrimaryImagePath(existingProduct, path)) return '';
          return existingImageDescriptions.querySelector(`[data-existing-image-index="${index}"]`)?.value.trim()
            ?? existingProduct.image_descriptions?.[index]
            ?? '';
        }),
        ...addedDescriptions.map((description, index) => (
          firstUploadIsPrimary && index === 0 ? '' : description
        ))
      ],
      status: pStatusInput.value
    };

    const result = id
      ? await supabase.from('products').update(product).eq('id', id)
      : await supabase.from('products').insert(product);

    if (result.error) {
      const cleanupMessage = await removeUploadedImages(uploadedPaths);
      const migrationMissing = result.error.code === '42703' || /image_description|description|images/i.test(result.error.message);
      showAdminError(migrationMissing
        ? `Faltan columnas para descripciones y fotos. Ejecuta supabase-catalog-migration.sql en Supabase.${cleanupMessage}`
        : `No se pudo guardar el producto: ${result.error.message}${cleanupMessage}`);
      return;
    }

    resetForm();
    await loadAdminProducts();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const cleanupMessage = await removeUploadedImages(uploadedPaths);
    showAdminError(`No se pudo guardar el producto: ${message}${cleanupMessage}`);
  } finally {
    formSubmitBtn.disabled = false;
  }
}

async function uploadProductImages(files, sku, uploadedPaths) {
  const uploadedUrls = [];
  const safeSku = sku.replace(/[^a-zA-Z0-9_-]/g, '-');

  for (const file of files) {
    if (!file.type.startsWith('image/')) {
      throw new Error(`El archivo "${file.name}" no es una imagen válida.`);
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
    const path = `${safeSku}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage
      .from('product-images')
      .upload(path, file, { contentType: file.type, upsert: false });

    if (error) throw error;

    uploadedPaths.push(path);
    const { data } = supabase.storage.from('product-images').getPublicUrl(path);
    uploadedUrls.push(data.publicUrl);
  }

  return uploadedUrls;
}

async function removeUploadedImages(paths) {
  if (paths.length === 0) return '';

  try {
    const { error } = await supabase.storage.from('product-images').remove(paths);
    return error
      ? ` No se pudieron limpiar las fotos subidas: ${error.message}`
      : '';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return ` No se pudieron limpiar las fotos subidas: ${message}`;
  }
}

function editProduct(id) {
  const product = productsList.find((item) => item.id === id);
  if (!product) return;

  productIdInput.value = product.id;
  pSkuInput.value = product.sku;
  pSkuInput.disabled = true;
  pNameInput.value = product.name;
  pDescriptionInput.value = product.description || '';
  pCategoryInput.value = product.category;
  pPriceInput.value = product.price;
  pImageInput.value = product.image;
  const primaryImageIndex = (product.images || []).findIndex(path => isPrimaryImagePath(product, path));
  pImageDescriptionInput.value = product.image_description
    || product.image_descriptions?.[primaryImageIndex]
    || '';
  pStatusInput.value = product.status;
  renderExistingImageDescriptionFields(product);
  renderNewImageDescriptionFields();

  formSubmitBtn.textContent = 'Actualizar Producto';
  cancelEditBtn.style.display = 'inline-block';
}

function renderExistingImageDescriptionFields(product) {
  existingImageDescriptions.replaceChildren();
  (product.images || []).forEach((path, index) => {
    if (isPrimaryImagePath(product, path)) return;

    const label = document.createElement('label');
    const description = document.createElement('textarea');
    const fileName = path.split('/').pop();

    description.id = `existing-image-description-${index}`;
    label.htmlFor = description.id;
    label.textContent = `Descripción de foto guardada: ${fileName}`;
    description.rows = 2;
    description.maxLength = 300;
    description.value = product.image_descriptions?.[index] || '';
    description.dataset.existingImageIndex = String(index);
    existingImageDescriptions.append(label, description);
  });
}

function isPrimaryImagePath(product, path) {
  const publicUrl = path.startsWith('http')
    ? path
    : supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl;
  return publicUrl === product.image;
}

function renderNewImageDescriptionFields() {
  newImageDescriptions.replaceChildren();
  Array.from(pImagesInput.files || []).forEach((file, index) => {
    const label = document.createElement('label');
    const description = document.createElement('textarea');

    description.id = `new-image-description-${index}`;
    label.htmlFor = description.id;
    label.textContent = `Descripción para ${file.name}`;
    description.rows = 2;
    description.maxLength = 300;
    description.dataset.newImageDescription = String(index);
    newImageDescriptions.append(label, description);
  });
}

async function deleteProduct(id) {
  const product = productsList.find((item) => item.id === id);
  if (!product || !confirm(`¿Estás seguro de que deseas eliminar el producto con SKU: ${product.sku}?`)) {
    return;
  }

  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) {
    showAdminError(`No se pudo eliminar el producto: ${error.message}`);
    return;
  }

  const cleanupMessage = await removeUploadedImages(product.images || []);
  await loadAdminProducts();
  if (cleanupMessage) showAdminError(`El producto se eliminó.${cleanupMessage}`);
}

function resetForm() {
  productForm.reset();
  productIdInput.value = '';
  existingImageDescriptions.replaceChildren();
  newImageDescriptions.replaceChildren();
  pSkuInput.disabled = false;
  formSubmitBtn.textContent = 'Guardar Producto';
  cancelEditBtn.style.display = 'none';
}

function showLoginError(message) {
  loginError.textContent = message;
}

function showAdminError(message) {
  adminError.textContent = message;
}
