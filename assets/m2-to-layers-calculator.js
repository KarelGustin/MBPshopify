import { Component } from '@theme/component';
import { ThemeEvents } from '@theme/events';

/**
 * Component that calculates number of layers based on m² input
 * Uses metafield custom.m2_per_laag for calculation
 * 
 * @typedef {Object} Refs
 * @property {HTMLInputElement} m2Input - The m² input field
 * @property {HTMLElement} layersDisplay - Display element for calculated layers
 * @property {HTMLElement} pricePerLayerValue - Display element for price per layer
 * @property {HTMLElement} unitPriceValue - Display element for price per m²
 * @property {HTMLElement} unitPriceBadge - Badge container for unit price
 * @property {HTMLElement} totalPriceValue - Display element for total price
 * 
 * @extends {Component<Refs>}
 */
class M2ToLayersCalculatorComponent extends Component {
  requiredRefs = ['m2Input'];
  
  #m2PerLayer = 1;
  #variantPrice = 0;
  #compareAtPrice = 0;
  #abortController = new AbortController();
  
  connectedCallback() {
    super.connectedCallback();
    
    // Haal m² per laag op uit data attribute (wordt gezet vanuit Liquid)
    const m2PerLayerAttr = this.dataset.m2PerLayer;
    if (m2PerLayerAttr) {
      this.#m2PerLayer = parseFloat(m2PerLayerAttr) || 1;
    }
    
    // Haal variant price op uit data attribute
    const variantPriceAttr = this.dataset.variantPrice;
    if (variantPriceAttr) {
      this.#variantPrice = parseFloat(variantPriceAttr) || 0;
    }
    
    // Haal compare at price op
    const compareAtPriceAttr = this.dataset.compareAtPrice;
    if (compareAtPriceAttr) {
      this.#compareAtPrice = parseFloat(compareAtPriceAttr) || 0;
    }
    
    // Zet initial value op 1 laag (m2_per_laag)
    if (this.refs.m2Input && this.refs.m2Input.value === '0' || !this.refs.m2Input.value) {
      this.refs.m2Input.value = this.#m2PerLayer.toFixed(1);
    }
    
    // Luister naar input events
    this.refs.m2Input.addEventListener('input', this.#handleM2Input);
    this.refs.m2Input.addEventListener('blur', this.#handleM2Blur);
    
    // Luister naar quantity selector updates om m² te updaten
    document.addEventListener('quantitySelectorUpdate', this.#handleQuantityUpdate);
    
    // Luister naar variant updates
    const closestSection = this.closest('.shopify-section, dialog');
    if (closestSection) {
      closestSection.addEventListener(ThemeEvents.variantUpdate, this.#onVariantUpdate, {
        signal: this.#abortController.signal
      });
    }
    
    // Initialiseer de berekening
    this.#calculateLayers();
    this.#updatePricePerLayer();
    this.#updateUnitPrice();
  }
  
  disconnectedCallback() {
    super.disconnectedCallback();
    this.#abortController.abort();
    this.refs.m2Input.removeEventListener('input', this.#handleM2Input);
    this.refs.m2Input.removeEventListener('blur', this.#handleM2Blur);
    document.removeEventListener('quantitySelectorUpdate', this.#handleQuantityUpdate);
  }
  
  #handleQuantityUpdate = (event) => {
    // Check if this update is for our product form
    const productForm = this.closest('product-form-component');
    if (!productForm || !(event.target instanceof Node) || !productForm.contains(event.target)) {
      return;
    }
    
    // Get quantity from event or quantity selector
    const quantitySelector = productForm.querySelector('quantity-selector-component');
    if (!quantitySelector) return;
    
    const quantity = parseInt(quantitySelector.refs.quantityInput.value) || 1;
    const m2Value = quantity * this.#m2PerLayer;
    
    // Update m² input
    this.refs.m2Input.value = m2Value.toFixed(1);
    this.#calculateLayers(false);
  };
  
  #onVariantUpdate = (event) => {
    // Check if this update is for our product
    if (event.detail?.data?.productId !== this.dataset.productId && !event.detail?.data?.newProduct) {
      return;
    }
    
    if (event.detail?.resource?.price) {
      this.#variantPrice = event.detail.resource.price;
      this.dataset.variantPrice = this.#variantPrice.toString();
      
      if (event.detail?.resource?.compare_at_price) {
        this.#compareAtPrice = event.detail.resource.compare_at_price;
        this.dataset.compareAtPrice = this.#compareAtPrice.toString();
      } else {
        this.#compareAtPrice = 0;
        this.dataset.compareAtPrice = '0';
      }
      
      this.#updatePricePerLayer();
      this.#updateUnitPrice();
    }
    
    // Try to get formatted prices from updated HTML
    const newCalculator = event.detail.data.html?.querySelector('m2-to-layers-calculator');
    if (newCalculator) {
      // Update unit price badge
      const newUnitPriceBadge = newCalculator.querySelector('[ref="unitPriceBadge"]');
      if (newUnitPriceBadge && this.refs.unitPriceBadge) {
        const newUnitPriceValue = newCalculator.querySelector('[ref="unitPriceValue"]');
        const newComparePrice = newCalculator.querySelector('.m2-calculator-unit-price__compare');
        
        if (newUnitPriceValue && this.refs.unitPriceValue) {
          this.refs.unitPriceValue.textContent = newUnitPriceValue.textContent;
        }
        
        // Update sale state
        if (newComparePrice) {
          if (!this.refs.unitPriceBadge.classList.contains('m2-calculator-unit-price--sale')) {
            this.refs.unitPriceBadge.classList.add('m2-calculator-unit-price--sale');
          }
          const currentCompare = this.refs.unitPriceBadge.querySelector('.m2-calculator-unit-price__compare');
          if (currentCompare) {
            currentCompare.textContent = newComparePrice.textContent;
          } else {
            const compareEl = document.createElement('s');
            compareEl.className = 'm2-calculator-unit-price__compare';
            compareEl.textContent = newComparePrice.textContent;
            this.refs.unitPriceBadge.insertBefore(compareEl, this.refs.unitPriceValue);
          }
        } else {
          this.refs.unitPriceBadge.classList.remove('m2-calculator-unit-price--sale');
          const currentCompare = this.refs.unitPriceBadge.querySelector('.m2-calculator-unit-price__compare');
          if (currentCompare) {
            currentCompare.remove();
          }
        }
      }
      
      // Update price per layer (legacy support)
      if (this.refs.pricePerLayerValue) {
        const newPriceValue = newCalculator.querySelector('[ref="pricePerLayerValue"]');
        if (newPriceValue) {
          this.refs.pricePerLayerValue.textContent = newPriceValue.textContent;
        }
      }
    }
  };
  
  #handleM2Input = () => {
    // Bij input: toon real-time berekening maar pas m² input niet aan
    this.#calculateLayers(false);
  };
  
  #handleM2Blur = () => {
    const m2Value = parseFloat(this.refs.m2Input.value) || 0;
    if (m2Value < 0) {
      this.refs.m2Input.value = '0';
      this.#calculateLayers(true);
      return;
    }
    
    // Bij blur: pas m² input aan naar exact aantal (ceil)
    this.#calculateLayers(true);
  };
  
  /**
   * Calculates layers and optionally adjusts m² input to exact amount
   * @param {boolean} adjustM2Input - Whether to adjust m² input to exact amount
   */
  #calculateLayers(adjustM2Input = false) {
    let m2Value = parseFloat(this.refs.m2Input.value) || 0;
    
    // Bereken aantal lagen (altijd naar boven afronden)
    const layers = Math.ceil(m2Value / this.#m2PerLayer);
    
    // Als adjustM2Input true is, pas m² aan naar exact aantal
    if (adjustM2Input && m2Value > 0) {
      const exactM2 = layers * this.#m2PerLayer;
      if (Math.abs(m2Value - exactM2) > 0.01) {
        // Alleen aanpassen als er een verschil is (meer dan 0.01 m²)
        m2Value = exactM2;
        this.refs.m2Input.value = exactM2.toFixed(1);
        
        // Voeg visuele feedback toe (subtiele animatie)
        this.refs.m2Input.classList.add('m2-input-adjusted');
        setTimeout(() => {
          this.refs.m2Input.classList.remove('m2-input-adjusted');
        }, 300);
      }
    }
    
    // Update de display als die bestaat
    if (this.refs.layersDisplay) {
      this.refs.layersDisplay.textContent = layers.toString();
    }
    
    // Update totaalprijs
    this.#updatePricePerLayer();
    
    // Update de quantity selector (stappen van 1 laag)
    const quantitySelector = this.closest('product-form-component')?.querySelector('quantity-selector-component');
    if (quantitySelector && quantitySelector.setValue) {
      const { min, max } = quantitySelector.getCurrentValues();
      const clampedLayers = Math.max(min || 1, max ? Math.min(max, layers) : layers);
      
      // Zet step op 1 (1 laag per stap)
      if (quantitySelector.refs.quantityInput) {
        quantitySelector.refs.quantityInput.step = '1';
      }
      
      quantitySelector.setValue(clampedLayers.toString());
      quantitySelector.onQuantityChange();
      quantitySelector.updateButtonStates();
    }
    
    // Dispatch custom event
    this.dispatchEvent(new CustomEvent('layers-calculated', {
      detail: { m2: m2Value, layers: layers },
      bubbles: true
    }));
  }
  
  /**
   * Updates the unit price display (price per m²)
   * variant.price = prijs per laag
   * prijs per m² = prijs per laag / m² per laag
   */
  #updateUnitPrice() {
    const unitPriceDisplay = this.refs.unitPriceValue;
    const unitPriceBadge = this.refs.unitPriceBadge;
    if (!unitPriceDisplay || this.#variantPrice <= 0 || this.#m2PerLayer <= 0) return;
    
    // Bereken prijs per m²: prijs per laag / m² per laag
    const pricePerLayerEuros = this.#variantPrice / 100;
    const pricePerM2Euros = pricePerLayerEuros / this.#m2PerLayer;
    const isOnSale = this.#compareAtPrice > this.#variantPrice;
    
    // Format price to match Shopify's money filter
    const formattedPrice = new Intl.NumberFormat('nl-NL', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(pricePerM2Euros);
    
    unitPriceDisplay.textContent = formattedPrice;
    
    // Update sale state
    if (unitPriceBadge) {
      if (isOnSale) {
        unitPriceBadge.classList.add('m2-calculator-unit-price--sale');
        const compareAtPricePerLayerEuros = this.#compareAtPrice / 100;
        const compareAtPricePerM2Euros = compareAtPricePerLayerEuros / this.#m2PerLayer;
        const formattedComparePrice = new Intl.NumberFormat('nl-NL', {
          style: 'currency',
          currency: 'EUR',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        }).format(compareAtPricePerM2Euros);
        
        let compareEl = unitPriceBadge.querySelector('.m2-calculator-unit-price__compare');
        if (!compareEl) {
          compareEl = document.createElement('s');
          compareEl.className = 'm2-calculator-unit-price__compare';
          unitPriceBadge.insertBefore(compareEl, unitPriceDisplay);
        }
        compareEl.textContent = formattedComparePrice;
      } else {
        unitPriceBadge.classList.remove('m2-calculator-unit-price--sale');
        const compareEl = unitPriceBadge.querySelector('.m2-calculator-unit-price__compare');
        if (compareEl) {
          compareEl.remove();
        }
      }
    }
  }

  /**
   * Updates the total price display
   * variant.price = prijs per laag
   * Totaalprijs = prijs per laag × aantal lagen
   */
  #updatePricePerLayer() {
    const totalPriceDisplay = this.refs.totalPriceValue || this.refs.pricePerLayerValue;
    if (!totalPriceDisplay || this.#variantPrice <= 0) return;
    
    const layers = this.getLayers();
    // Totaalprijs = prijs per laag × aantal lagen
    const totalPrice = this.#variantPrice * layers;
    const priceInEuros = totalPrice / 100;
    
    // Format price to match Shopify's money filter (nl-NL format)
    const formattedPrice = new Intl.NumberFormat('nl-NL', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(priceInEuros);
    
    totalPriceDisplay.textContent = formattedPrice;
  }
  
  /**
   * Gets the current m² value
   * @returns {number}
   */
  getM2Value() {
    return parseFloat(this.refs.m2Input.value) || 0;
  }
  
  /**
   * Gets the calculated layers
   * @returns {number}
   */
  getLayers() {
    const m2Value = this.getM2Value();
    return Math.ceil(m2Value / this.#m2PerLayer);
  }
}

if (!customElements.get('m2-to-layers-calculator')) {
  customElements.define('m2-to-layers-calculator', M2ToLayersCalculatorComponent);
}

