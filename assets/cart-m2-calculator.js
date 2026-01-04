import { Component } from '@theme/component';
import { ThemeEvents } from '@theme/events';

/**
 * Cart-specific m² calculator component
 * Calculates layers based on m² input and updates cart quantity selector
 *
 * Expected markup inside <cart-m2-calculator>:
 * - <input ref="m2Input" ... />
 * - (optional) <span ref="layersDisplay"></span>
 * - (optional) <span ref="totalPriceDisplay"></span>
 *
 * Data attributes:
 * - data-m2-per-layer="1.2"
 * - data-variant-price="499" (cents, price per layer)
 * - data-line-index="1" (IMPORTANT: should be 1-based Shopify cart line index)
 *
 * Adds an update button (round, arrow up) next to the input that forces cart update.
 *
 * @typedef {Object} Refs
 * @property {HTMLInputElement} m2Input
 * @property {HTMLElement} [layersDisplay]
 * @property {HTMLElement} [totalPriceDisplay]
 *
 * @extends {Component<Refs>}
 */
class CartM2CalculatorComponent extends Component {
  requiredRefs = ['m2Input'];

  #m2PerLayer = 1;
  #variantPrice = 0;
  #lineIndex = null;

  #abortController = new AbortController();
  #isUpdatingFromQuantity = false;

  // UI
  #updateButton = null;

  connectedCallback() {
    super.connectedCallback();

    // Read config
    const m2PerLayerAttr = this.dataset.m2PerLayer;
    if (m2PerLayerAttr) this.#m2PerLayer = parseFloat(m2PerLayerAttr) || 1;

    const variantPriceAttr = this.dataset.variantPrice;
    if (variantPriceAttr) this.#variantPrice = parseFloat(variantPriceAttr) || 0;

    const lineIndexAttr = this.dataset.lineIndex;
    if (lineIndexAttr !== undefined && lineIndexAttr !== null && lineIndexAttr !== '') {
      this.#lineIndex = parseInt(lineIndexAttr, 10);
      if (!Number.isFinite(this.#lineIndex)) this.#lineIndex = null;
    }

    // Build update button UI next to the input
    this.#ensureUpdateButton();

    // Init m² from current quantity
    this.#initializeFromQuantity();

    // Listeners: m² input
    this.refs.m2Input.addEventListener('input', this.#handleM2Input);
    this.refs.m2Input.addEventListener('blur', this.#handleM2Blur);
    this.refs.m2Input.addEventListener('keydown', this.#handleM2Keydown);

    // Listeners: update button - ADD WITH DELAY TO ENSURE BUTTON IS READY
    if (this.#updateButton) {
      // Use requestAnimationFrame to ensure button is fully in DOM
      requestAnimationFrame(() => {
        if (this.#updateButton) {
          this.#updateButton.addEventListener('click', this.#handleUpdateButtonClick);
        }
      });
    } else {
      console.warn('Cart M2 Calculator: Update button not found');
    }

    // Listeners: theme events
    document.addEventListener(ThemeEvents.quantitySelectorUpdate, this.#handleQuantityUpdate, {
      signal: this.#abortController.signal
    });

    document.addEventListener(ThemeEvents.cartUpdate, this.#handleCartUpdate, {
      signal: this.#abortController.signal
    });

    // Initial compute
    this.#calculateLayers(false);
    this.#updateTotalPrice();
    this.#syncButtonState();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#abortController.abort();

    this.refs.m2Input.removeEventListener('input', this.#handleM2Input);
    this.refs.m2Input.removeEventListener('blur', this.#handleM2Blur);
    this.refs.m2Input.removeEventListener('keydown', this.#handleM2Keydown);

    this.#updateButton?.removeEventListener('click', this.#handleUpdateButtonClick);
  }

  /* -----------------------------
   * UI: Update button
   * ----------------------------- */
  #ensureUpdateButton() {
    // Find existing button in HTML (pre-rendered)
    const existing = this.querySelector('[data-m2-update-button]');
    if (existing) {
      this.#updateButton = existing;
      return;
    }

    // Fallback: create button if not found in HTML (shouldn't happen, but safety)
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-m2-update-button', 'true');
    btn.setAttribute('aria-label', 'Update aantal lagen');
    btn.title = 'Update aantal lagen';
    btn.className = 'cart-m2-calculator__update-button';

    // Arrow-up icon (SVG)
    btn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 5l7 7-1.4 1.4L13 8.8V20h-2V8.8L6.4 13.4 5 12l7-7z"></path>
      </svg>
    `;

    // Insert after the unit span, within the input-wrapper
    const inputWrapper = this.refs.m2Input.closest('.cart-m2-calculator__input-wrapper');
    const unitSpan = inputWrapper?.querySelector('.cart-m2-calculator__unit');
    
    if (unitSpan) {
      unitSpan.insertAdjacentElement('afterend', btn);
    } else {
      // Fallback: insert after input if unit span not found
      this.refs.m2Input.insertAdjacentElement('afterend', btn);
    }
    
    this.#updateButton = btn;
  }

  #setButtonLoading(isLoading) {
    if (!this.#updateButton) return;
    this.#updateButton.disabled = !!isLoading;

    if (isLoading) {
      this.#updateButton.style.opacity = '0.6';
      this.#updateButton.style.pointerEvents = 'none';
    } else {
      this.#updateButton.style.opacity = '';
      this.#updateButton.style.pointerEvents = '';
    }
  }

  #syncButtonState() {
    if (!this.#updateButton) return;

    // Disable button if we can't update cart
    const canUpdate = Number.isInteger(this.#lineIndex) && this.#lineIndex > 0;
    this.#updateButton.disabled = !canUpdate;
    if (!canUpdate) {
      this.#updateButton.style.opacity = '0.35';
      this.#updateButton.style.cursor = 'not-allowed';
    }
  }

  /* -----------------------------
   * Init from quantity
   * ----------------------------- */
  #initializeFromQuantity() {
    const cartItemCard = this.closest('.cart-item-card');
    const quantitySelector = cartItemCard?.querySelector('cart-quantity-selector-component');
    const quantityInput = quantitySelector?.querySelector('input[type="number"]');

    if (!quantityInput) return;

    const currentQuantity = parseInt(quantityInput.value, 10) || 0; // quantity == layers
    const currentM2 = currentQuantity * this.#m2PerLayer;
    this.refs.m2Input.value = currentM2.toFixed(1);
  }

  /* -----------------------------
   * Theme events
   * ----------------------------- */
  #handleQuantityUpdate = (event) => {
    // Avoid circular updates: if we initiated the change, ignore the echo
    if (this.#isUpdatingFromQuantity) return;

    // Match line (some themes use 1-based "cartLine")
    const cartLine = event.detail?.cartLine;
    if (Number.isInteger(this.#lineIndex) && cartLine !== this.#lineIndex) return;

    // quantity == layers
    const quantity = parseInt(event.detail?.quantity, 10) || 0;
    const newM2 = quantity * this.#m2PerLayer;

    this.refs.m2Input.value = newM2.toFixed(1);
    this.#calculateLayers(false);
    this.#updateTotalPrice();
  };

  #handleCartUpdate = () => {
    // After server response, sync from DOM again
    setTimeout(() => {
      this.#initializeFromQuantity();
      this.#calculateLayers(false);
      this.#updateTotalPrice();
    }, 100);
  };

  /* -----------------------------
   * Input handlers
   * ----------------------------- */
  #handleM2Input = () => {
    this.#calculateLayers(false);
    this.#updateTotalPrice();
  };

  #handleM2Blur = () => {
    this.#normalizeAndMaybeUpdate(true);
  };

  #handleM2Keydown = (e) => {
    // Enter = update (like "apply")
    if (e.key === 'Enter') {
      e.preventDefault();
      this.#normalizeAndMaybeUpdate(true);
    }
  };

  #handleUpdateButtonClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    console.log('Cart M2 Calculator: Update button clicked, m2 value:', this.refs.m2Input.value);
    this.#normalizeAndMaybeUpdate(true);
  };

  #normalizeAndMaybeUpdate(shouldUpdateCart) {
    let m2Value = parseFloat(this.refs.m2Input.value) || 0;

    if (m2Value < 0) {
      this.refs.m2Input.value = '0.0';
      this.#calculateLayers(false);
      this.#updateTotalPrice();
      return;
    }

    // Normalize to exact m² (ceil to layers)
    this.#calculateLayers(true);
    this.#updateTotalPrice();

    if (shouldUpdateCart) {
      this.#updateCartQuantity();
    }
  }

  /* -----------------------------
   * Core calc
   * ----------------------------- */
  #calculateLayers(adjustM2Input = false) {
    let m2Value = parseFloat(this.refs.m2Input.value) || 0;

    // quantity == layers (always ceil)
    const layers = Math.ceil(m2Value / this.#m2PerLayer);

    if (adjustM2Input && m2Value > 0) {
      const exactM2 = layers * this.#m2PerLayer;
      if (Math.abs(m2Value - exactM2) > 0.01) {
        m2Value = exactM2;
        this.refs.m2Input.value = exactM2.toFixed(1);

        this.refs.m2Input.classList.add('m2-input-adjusted');
        setTimeout(() => this.refs.m2Input.classList.remove('m2-input-adjusted'), 300);
      }
    }

    if (this.refs.layersDisplay) {
      this.refs.layersDisplay.textContent = String(layers);
    }

    this.dispatchEvent(
      new CustomEvent('cart-m2-calculated', {
        detail: { m2: m2Value, layers },
        bubbles: true
      })
    );
  }

  /* -----------------------------
   * Cart update
   * ----------------------------- */
  #updateCartQuantity() {
    // Must have a valid (1-based) line index
    if (!Number.isInteger(this.#lineIndex) || this.#lineIndex <= 0) {
      console.warn('Cart M2 Calculator: Invalid line index', this.#lineIndex);
      return;
    }

    const layers = this.getLayers(); // quantity
    console.log('Cart M2 Calculator: Updating cart - line', this.#lineIndex, 'quantity', layers);
    
    // Directly use cart-items-component updateQuantity - don't rely on hidden quantity selector
    const cartItemsComponent =
      this.closest('cart-items-component') ||
      document.querySelector('cart-drawer cart-items-component') ||
      document.querySelector('cart-items-component');

    if (!cartItemsComponent?.updateQuantity) {
      console.error('Cart M2 Calculator: cart-items-component not found or updateQuantity method missing', {
        found: !!cartItemsComponent,
        hasMethod: !!(cartItemsComponent?.updateQuantity)
      });
      return;
    }

    this.#isUpdatingFromQuantity = true;
    this.#setButtonLoading(true);

    // Directly update cart via cart-items-component
    cartItemsComponent.updateQuantity({
      line: this.#lineIndex,
      quantity: layers,
      action: 'change'
    });

    // Reset flags after a short delay; cartUpdate event will resync anyway
    setTimeout(() => {
      this.#isUpdatingFromQuantity = false;
      this.#setButtonLoading(false);
    }, 500);
  }

  /* -----------------------------
   * Price
   * ----------------------------- */
  #updateTotalPrice() {
    const cartItemCard = this.closest('.cart-item-card');
    const totalPriceDisplay =
      cartItemCard?.querySelector('[ref="totalPriceDisplay"]') || this.refs.totalPriceDisplay;

    if (!totalPriceDisplay || this.#variantPrice <= 0) return;

    const layers = this.getLayers();
    const totalPrice = this.#variantPrice * layers; // cents
    const priceInEuros = totalPrice / 100;

    const formattedPrice = new Intl.NumberFormat('nl-NL', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(priceInEuros);

    totalPriceDisplay.textContent = formattedPrice;
  }

  /* -----------------------------
   * Public helpers
   * ----------------------------- */
  getM2Value() {
    return parseFloat(this.refs.m2Input.value) || 0;
  }

  getLayers() {
    const m2Value = this.getM2Value();
    return Math.ceil(m2Value / this.#m2PerLayer);
  }
}

if (!customElements.get('cart-m2-calculator')) {
  customElements.define('cart-m2-calculator', CartM2CalculatorComponent);
}
