import { Component } from '@theme/component';

/**
 * MBP Design Agent Component
 * Handles photo upload, AI generation, and caching
 * 
 * @typedef {Object} Refs
 * @property {HTMLElement} mainContainer - Main container
 * @property {HTMLElement} uploadContainer - Upload container
 * @property {HTMLInputElement} fileInput - File input
 * @property {HTMLElement} imageContainer - Image container
 * @property {HTMLImageElement} displayImage - Display image (preview or result)
 * @property {HTMLElement} loadingOverlay - Loading overlay
 * @property {HTMLButtonElement} removeImageButton - Remove image button
 * @property {HTMLElement} qualityCheck - Quality check bar
 * @property {HTMLElement} qualityStatus - Quality status text
 * @property {HTMLElement} actionsContainer - Actions container (generate button)
 * @property {HTMLButtonElement} generateButton - Generate button
 * @property {HTMLElement} resultActions - Result actions (share, try again)
 * @property {HTMLButtonElement} shareButton - Share button
 * @property {HTMLButtonElement} tryAgainButton - Try again button
 * @property {HTMLElement} errorSection - Error section
 * @property {HTMLElement} errorText - Error text
 * @property {HTMLButtonElement} errorRetryButton - Error retry button
 * @property {HTMLElement} emailModal - Email modal dialog component
 * @property {HTMLDialogElement} emailDialog - Email dialog element
 * @property {HTMLInputElement} emailModalInput - Email modal input field
 * @property {HTMLButtonElement} emailModalSubmit - Email modal submit button
 * @property {HTMLButtonElement} emailModalCloseButton - Email modal close button
 * 
 * @extends {Component<Refs>}
 */
class MBPDesignAgentComponent extends Component {
  requiredRefs = [
    'mainContainer',
    'uploadContainer',
    'fileInput',
    'imageContainer',
    'displayImage',
    'loadingOverlay',
    'removeImageButton',
    'qualityCheck',
    'qualityStatus',
    'actionsContainer',
    'generateButton',
    'resultActions',
    'shareButton',
    'tryAgainButton',
    'errorSection',
    'errorText',
    'errorRetryButton',
    'emailModal',
    'emailDialog',
    'emailModalInput',
    'emailModalSubmit',
    'emailModalCloseButton'
  ];

  #productId = /** @type {string | null} */ (null);
  #productImageUrl = '';
  #apiEndpoint = '';
  #cachedEmail = /** @type {string | null} */ (null);
  #cachedUserPhoto = /** @type {string | null} */ (null);
  #cachedResult = /** @type {{imageUrl: string, timestamp: number} | null} */ (null);

  // Storage keys
  static STORAGE_KEYS = {
    EMAIL: 'mbp_design_agent_email',
    USER_PHOTO: 'mbp_design_agent_user_photo',
    RESULT_PREFIX: 'mbp_design_agent_result_'
  };

  connectedCallback() {
    super.connectedCallback();

    this.#productId = this.dataset.productId || null;
    this.#productImageUrl = this.dataset.productImageUrl || '';
    this.#apiEndpoint = this.dataset.apiEndpoint || '';

    // Load cached data
    this.#loadCachedData();

    // Initialize UI state
    this.#initializeUI();

    // Listen to email form submit
    const emailForm = this.querySelector('#mbp-email-form');
    if (emailForm) {
      emailForm.addEventListener('submit', this.handleEmailModalSubmit);
    }
  }

  /**
   * Load cached data from localStorage
   */
  #loadCachedData() {
    try {
      // Load cached email
      const cachedEmail = localStorage.getItem(MBPDesignAgentComponent.STORAGE_KEYS.EMAIL);
      if (cachedEmail) {
        this.#cachedEmail = cachedEmail;
      }

      // Load cached user photo
      const cachedPhoto = localStorage.getItem(MBPDesignAgentComponent.STORAGE_KEYS.USER_PHOTO);
      if (cachedPhoto) {
        this.#cachedUserPhoto = cachedPhoto;
      }

      // Load cached result for this product
      if (this.#productId) {
        const cachedResult = localStorage.getItem(
          MBPDesignAgentComponent.STORAGE_KEYS.RESULT_PREFIX + this.#productId
        );
        if (cachedResult) {
          try {
            this.#cachedResult = JSON.parse(cachedResult);
          } catch (e) {
            console.error('Error parsing cached result:', e);
          }
        }
      }
    } catch (e) {
      console.error('Error loading cached data:', e);
    }
  }

  /**
   * Initialize UI based on cached data
   */
  #initializeUI() {
    // If result is cached for this product, show result
    if (this.#cachedResult && 'imageUrl' in this.#cachedResult && this.#cachedResult.imageUrl) {
      this.#showResult(this.#cachedResult.imageUrl);
    } else if (this.#cachedUserPhoto) {
      // If user photo is cached, show preview
      this.#showPreview(this.#cachedUserPhoto);
    } else {
      // Show upload container
      this.refs.uploadContainer.hidden = false;
      this.refs.imageContainer.hidden = true;
      this.refs.qualityCheck.hidden = true;
      this.refs.actionsContainer.hidden = true;
      this.refs.resultActions.hidden = true;
    }
  }

  /**
   * Handle email modal input keydown (Enter key)
   */
  handleEmailModalKeydown = (/** @type {KeyboardEvent} */ event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const form = (event.target instanceof HTMLElement) ? event.target.closest('form') : null;
      if (form instanceof HTMLFormElement) {
        form.requestSubmit();
      }
    }
  };

  /**
   * Show email modal
   */
  #showEmailModal() {
    const dialogComponent = /** @type {any} */ (this.refs.emailModal);
    if (dialogComponent && typeof dialogComponent.showDialog === 'function') {
      dialogComponent.showDialog();
    } else if (this.refs.emailDialog && this.refs.emailDialog instanceof HTMLDialogElement) {
      this.refs.emailDialog.showModal();
    }
    
    // Focus email input
    const emailInput = this.refs.emailModalInput;
    if (emailInput && emailInput instanceof HTMLInputElement) {
      setTimeout(() => {
        emailInput.focus();
      }, 100);
    }
  }

  /**
   * Close email modal
   */
  closeEmailModal = () => {
    const dialogComponent = /** @type {any} */ (this.refs.emailModal);
    if (dialogComponent && typeof dialogComponent.closeDialog === 'function') {
      dialogComponent.closeDialog();
    } else if (this.refs.emailDialog && this.refs.emailDialog instanceof HTMLDialogElement) {
      this.refs.emailDialog.close();
    }
  };

  /**
   * Handle email modal form submit
   */
  handleEmailModalSubmit = async (/** @type {Event} */ event) => {
    event.preventDefault();
    
    const emailInput = this.refs.emailModalInput;
    if (!emailInput || !(emailInput instanceof HTMLInputElement)) return;
    
    const email = emailInput.value.trim();
    if (!this.#validateEmail(email)) {
      emailInput.focus();
      emailInput.classList.add('mbp-design-agent__email-modal-input--error');
      setTimeout(() => {
        emailInput.classList.remove('mbp-design-agent__email-modal-input--error');
      }, 2000);
      return;
    }

    // Save email to localStorage
    try {
      localStorage.setItem(MBPDesignAgentComponent.STORAGE_KEYS.EMAIL, email);
      this.#cachedEmail = email;
    } catch (e) {
      console.error('Error saving email:', e);
    }

    // Submit to Shopify customer form
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    if (!form) return;
    const formData = new FormData(form);
    
    try {
      const response = await fetch('/contact', {
        method: 'POST',
        body: formData,
        headers: {
          'X-Requested-With': 'XMLHttpRequest'
        }
      });

      // Close modal regardless of response
      this.closeEmailModal();

      // Start generation
      await this.#startGeneration();
    } catch (error) {
      console.error('Error submitting email:', error);
      // Close modal and continue anyway
      this.closeEmailModal();
      await this.#startGeneration();
    }
  };

  /**
   * Validate email format
   */
  #validateEmail(/** @type {string} */ email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  /**
   * Handle file selection
   */
  handleFileSelect = (/** @type {Event} */ event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.files) return;
    const file = target.files[0];
    if (!file) return;

    // Validate file type
    if (!file.type.match(/^image\/(jpeg|jpg|png)$/)) {
      this.#showError('Alleen JPG en PNG bestanden zijn toegestaan.');
      return;
    }

    // Validate file size (10MB max)
    if (file.size > 10 * 1024 * 1024) {
      this.#showError('Bestand is te groot. Maximum 10MB.');
      return;
    }

    // Read file and show preview
    const reader = new FileReader();
    reader.onload = (e) => {
      const imageDataUrl = /** @type {string} */ (e.target?.result || '');
      if (!imageDataUrl) return;
      
      // Save to localStorage
      try {
        localStorage.setItem(MBPDesignAgentComponent.STORAGE_KEYS.USER_PHOTO, imageDataUrl);
        this.#cachedUserPhoto = imageDataUrl;
      } catch (err) {
        // If localStorage is full, try to clear old data
        if (err.name === 'QuotaExceededError') {
          console.warn('LocalStorage quota exceeded, clearing old cache');
          this.#clearOldCache();
          try {
            localStorage.setItem(MBPDesignAgentComponent.STORAGE_KEYS.USER_PHOTO, imageDataUrl);
            this.#cachedUserPhoto = imageDataUrl;
          } catch (e2) {
            console.error('Error saving photo after cache clear:', e2);
          }
        }
      }

      // Show preview and check quality
      this.#showPreview(imageDataUrl);
      this.#checkQuality(file);
    };
    reader.onerror = () => {
      this.#showError('Fout bij het lezen van het bestand.');
    };
    reader.readAsDataURL(file);
  };

  /**
   * Show preview image
   */
  #showPreview(/** @type {string} */ imageDataUrl) {
    this.refs.uploadContainer.hidden = true;
    this.refs.imageContainer.hidden = false;
    this.refs.displayImage.src = imageDataUrl;
    this.refs.qualityCheck.hidden = false;
    this.refs.actionsContainer.hidden = false;
    this.refs.resultActions.hidden = true;
    this.refs.errorSection.hidden = true;
  }

  /**
   * Check image quality
   */
  async #checkQuality(/** @type {File} */ file) {
    this.refs.qualityStatus.textContent = 'Foto kwaliteit wordt gecontroleerd...';
    this.refs.qualityCheck.className = 'mbp-design-agent__quality-check';
    
    // Simple quality check based on file size and dimensions
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const width = img.width;
      const height = img.height;
      const fileSizeMB = file.size / (1024 * 1024);
      
      // Quality criteria
      const isGoodResolution = width >= 800 && height >= 600;
      const isGoodSize = fileSizeMB >= 0.5 && fileSizeMB <= 10;
      
      if (isGoodResolution && isGoodSize) {
        this.refs.qualityStatus.textContent = '✓ Foto kwaliteit is goed';
        this.refs.qualityCheck.className = 'mbp-design-agent__quality-check mbp-design-agent__quality-check--good';
      } else if (width >= 400 && height >= 300) {
        this.refs.qualityStatus.textContent = '⚠ Foto kwaliteit is redelijk, betere resultaten met hogere resolutie';
        this.refs.qualityCheck.className = 'mbp-design-agent__quality-check mbp-design-agent__quality-check--warning';
      } else {
        this.refs.qualityStatus.textContent = '⚠ Foto kwaliteit is laag, upload een foto met hogere resolutie voor betere resultaten';
        this.refs.qualityCheck.className = 'mbp-design-agent__quality-check mbp-design-agent__quality-check--warning';
      }
    };
    
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      this.refs.qualityStatus.textContent = '⚠ Kon foto kwaliteit niet controleren';
      this.refs.qualityCheck.className = 'mbp-design-agent__quality-check mbp-design-agent__quality-check--warning';
    };
    
    img.src = objectUrl;
  }

  /**
   * Clear old cache to free up space
   */
  #clearOldCache() {
    try {
      // Clear old results (keep only last 5 products)
      const keys = Object.keys(localStorage);
      const resultKeys = keys.filter(key => 
        key.startsWith(MBPDesignAgentComponent.STORAGE_KEYS.RESULT_PREFIX)
      );
      
      if (resultKeys.length > 5) {
        // Sort by timestamp if available, or remove oldest
        resultKeys.slice(0, resultKeys.length - 5).forEach(key => {
          localStorage.removeItem(key);
        });
      }
    } catch (e) {
      console.error('Error clearing old cache:', e);
    }
  }

  /**
   * Handle remove image
   */
  handleRemoveImage = () => {
    // Clear preview
    this.refs.displayImage.src = '';
    this.refs.fileInput.value = '';

    // Clear from localStorage
    try {
      localStorage.removeItem(MBPDesignAgentComponent.STORAGE_KEYS.USER_PHOTO);
      this.#cachedUserPhoto = null;
    } catch (e) {
      console.error('Error removing photo from cache:', e);
    }

    // Reset UI
    this.refs.uploadContainer.hidden = false;
    this.refs.imageContainer.hidden = true;
    this.refs.qualityCheck.hidden = true;
    this.refs.actionsContainer.hidden = true;
    this.refs.resultActions.hidden = true;
    this.refs.errorSection.hidden = true;
  };

  /**
   * Handle generate button click
   */
  handleGenerate = async () => {
    if (!this.#cachedUserPhoto) {
      this.#showError('Upload eerst een foto.');
      return;
    }

    // Check if we have cached result for this product
    if (this.#cachedResult && 'imageUrl' in this.#cachedResult && this.#cachedResult.imageUrl) {
      this.#showResult(this.#cachedResult.imageUrl);
      return;
    }

    // Check if email is needed (first generation)
    const isFirstGeneration = !this.#cachedEmail;
    
    if (isFirstGeneration) {
      // Show email modal first
      this.#showEmailModal();
      return; // Wait for email submission, then #startGeneration will be called
    }

    // Start generation directly if email exists
    await this.#startGeneration();
  };

  /**
   * Start the generation process
   */
  async #startGeneration() {
    if (!this.#cachedUserPhoto) {
      this.#showError('Upload eerst een foto.');
      return;
    }

    // Show loading overlay
    this.refs.loadingOverlay.hidden = false;
    if (this.refs.generateButton && this.refs.generateButton instanceof HTMLButtonElement) {
      this.refs.generateButton.disabled = true;
    }
    
    // Hide actions and result
    this.refs.actionsContainer.hidden = true;
    this.refs.resultActions.hidden = true;
    this.refs.errorSection.hidden = true;

    try {
      // Prepare form data
      const formData = new FormData();
      
      // Convert data URL to blob
      if (!this.#cachedUserPhoto) {
        throw new Error('Geen foto beschikbaar');
      }
      const userPhotoBlob = await this.#dataURLtoBlob(this.#cachedUserPhoto);
      formData.append('user_photo', userPhotoBlob, 'user_photo.jpg');
      
      // Get product image
      if (this.#productImageUrl) {
        try {
          const productImageResponse = await fetch(this.#productImageUrl);
          const productImageBlob = await productImageResponse.blob();
          formData.append('product_photo', productImageBlob, 'product_photo.jpg');
        } catch (e) {
          console.warn('Could not fetch product image:', e);
        }
      }

      formData.append('product_id', this.#productId || '');
      formData.append('email', this.#cachedEmail || '');

      // Determine API endpoint
      let apiUrl = this.dataset.apiEndpoint || this.#apiEndpoint;
      if (!apiUrl) {
        // Default to Shopify App Proxy pattern
        apiUrl = '/apps/mbp-design-agent/api/generate';
      }

      // Make API call
      const headers = {};
      
      // If Supabase endpoint, add authorization header
      if (apiUrl.includes('supabase.co')) {
        // Note: Add your Supabase anon key if needed
        // headers['Authorization'] = 'Bearer YOUR_SUPABASE_ANON_KEY';
      }
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: headers,
        body: formData
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }

      const result = await response.json();

      if (!result.success || !result.image_url) {
        throw new Error(result.error || 'Geen afbeelding ontvangen van de server.');
      }

      // Save result to cache
      const resultData = {
        imageUrl: result.image_url,
        timestamp: Date.now()
      };
      
      try {
        localStorage.setItem(
          MBPDesignAgentComponent.STORAGE_KEYS.RESULT_PREFIX + this.#productId,
          JSON.stringify(resultData)
        );
        this.#cachedResult = resultData;
      } catch (e) {
        console.warn('Could not cache result:', e);
      }

      // Hide loading overlay and show result
      if (this.refs.loadingOverlay) {
        this.refs.loadingOverlay.hidden = true;
      }
      this.#showResult(result.image_url);

    } catch (error) {
      console.error('Error generating visualization:', error);
      if (this.refs.loadingOverlay) {
        this.refs.loadingOverlay.hidden = true;
      }
      this.#showError(
        /** @type {Error} */ (error).message || 'Er is een fout opgetreden bij het genereren van de visualisatie. Probeer het later opnieuw.'
      );
    } finally {
      if (this.refs.generateButton && this.refs.generateButton instanceof HTMLButtonElement) {
        this.refs.generateButton.disabled = false;
      }
    }
  }

  /**
   * Convert data URL to blob
   */
  #dataURLtoBlob(/** @type {string} */ dataURL) {
    return new Promise((resolve, reject) => {
      try {
        const arr = dataURL.split(',');
        if (!arr[0]) {
          reject(new Error('Invalid data URL format'));
          return;
        }
        const mimeMatch = arr[0].match(/:(.*?);/);
        if (!mimeMatch || !mimeMatch[1]) {
          reject(new Error('Invalid data URL format'));
          return;
        }
        const mime = mimeMatch[1];
        if (!arr[1]) {
          reject(new Error('Invalid data URL: missing data'));
          return;
        }
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        resolve(new Blob([u8arr], { type: mime }));
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * Show result
   */
  #showResult(/** @type {string} */ imageUrl) {
    this.refs.displayImage.src = imageUrl;
    this.refs.loadingOverlay.hidden = true;
    this.refs.qualityCheck.hidden = true;
    this.refs.actionsContainer.hidden = true;
    this.refs.resultActions.hidden = false;
    this.refs.errorSection.hidden = true;
  }

  /**
   * Show error
   */
  #showError(/** @type {string} */ message) {
    this.refs.errorText.textContent = message;
    this.refs.errorSection.hidden = false;
    this.refs.loadingOverlay.hidden = true;
    this.refs.actionsContainer.hidden = false;
    this.refs.resultActions.hidden = true;
  }

  /**
   * Handle share button click
   */
  handleShare = async () => {
    const imageUrl = this.refs.displayImage.src;
    if (!imageUrl) return;

    // Check if Web Share API is available
    if (navigator.share && navigator.canShare) {
      try {
        // Fetch image as blob for sharing
        const response = await fetch(imageUrl);
        const blob = await response.blob();
        const file = new File([blob], `mbp-visualisatie-${Date.now()}.jpg`, { type: 'image/jpeg' });

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'Mijn AI visualisatie',
            text: 'Bekijk mijn AI-gegenereerde visualisatie!'
          });
          return;
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('Error sharing:', err);
        }
      }
    }

    // Fallback: copy to clipboard or download
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/jpeg': blob })
      ]);
      alert('Afbeelding gekopieerd naar klembord!');
    } catch (err) {
      // Final fallback: download
      const link = document.createElement('a');
      link.href = imageUrl;
      link.download = `mbp-visualisatie-${this.#productId || 'unknown'}-${Date.now()}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  /**
   * Handle try again button click
   */
  handleTryAgain = () => {
    // Clear result
    this.refs.displayImage.src = '';
    this.refs.resultActions.hidden = true;

    // Clear cached result
    if (this.#productId) {
      try {
        localStorage.removeItem(
          MBPDesignAgentComponent.STORAGE_KEYS.RESULT_PREFIX + this.#productId
        );
        this.#cachedResult = null;
      } catch (e) {
        console.error('Error clearing cached result:', e);
      }
    }

    // Show preview again if we have a photo
    if (this.#cachedUserPhoto) {
      this.#showPreview(this.#cachedUserPhoto);
    } else {
      this.refs.uploadContainer.hidden = false;
      this.refs.imageContainer.hidden = true;
      this.refs.qualityCheck.hidden = true;
      this.refs.actionsContainer.hidden = true;
    }
  };

  /**
   * Handle error retry button click
   */
  handleErrorRetry = () => {
    this.refs.errorSection.hidden = true;
    this.handleGenerate();
  };
}

if (!customElements.get('mbp-design-agent-component')) {
  customElements.define('mbp-design-agent-component', MBPDesignAgentComponent);
}

