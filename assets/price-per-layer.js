import { Component } from '@theme/component';
import { ThemeEvents, VariantUpdateEvent } from '@theme/events';

/**
 * Component that displays price per layer instead of price per m²
 * Updates when variant changes via variant update events
 * 
 * @typedef {Object} Refs
 * @property {HTMLElement} pricePerLayerDisplay - Element to display price per layer
 * 
 * @extends {Component<Refs>}
 */
class PricePerLayerComponent extends Component {
  requiredRefs = ['pricePerLayerDisplay'];
  
  #m2PerLayer = 1;
  #abortController = new AbortController();
  
  connectedCallback() {
    super.connectedCallback();
    
    // Haal m² per laag op uit data attribute
    const m2PerLayerAttr = this.dataset.m2PerLayer;
    if (m2PerLayerAttr) {
      this.#m2PerLayer = parseFloat(m2PerLayerAttr) || 1;
    }
    
    // Luister naar variant updates
    const closestSection = this.closest('.shopify-section, dialog');
    if (closestSection) {
      closestSection.addEventListener(ThemeEvents.variantUpdate, this.#onVariantUpdate, {
        signal: this.#abortController.signal
      });
    }
  }
  
  disconnectedCallback() {
    super.disconnectedCallback();
    this.#abortController.abort();
  }
  
  #onVariantUpdate = (event) => {
    // Check if this update is for our product
    if (event.detail?.data?.productId !== this.dataset.productId && !event.detail?.data?.newProduct) {
      return;
    }
    
    // Find the new price-per-layer element in the updated HTML
    const newPricePerLayer = event.detail.data.html?.querySelector('price-per-layer');
    if (!newPricePerLayer) return;
    
    // Update the price display from the new element
    const newPriceDisplay = newPricePerLayer.querySelector('[ref="pricePerLayerDisplay"]');
    const currentPriceDisplay = this.refs.pricePerLayerDisplay;
    
    if (newPriceDisplay && currentPriceDisplay) {
      currentPriceDisplay.textContent = newPriceDisplay.textContent;
    }
  };
}

if (!customElements.get('price-per-layer')) {
  customElements.define('price-per-layer', PricePerLayerComponent);
}

