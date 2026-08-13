<script setup>
</script>

<template>
    <div class="iframe-container">
        <iframe 
            src="/src/components/index.html" 
            class="iframe-content"
            title="MediaServer RTC"
        ></iframe>
    </div>
</template>

<style scoped>
html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
}

.iframe-container {
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
}

.iframe-content {
    width: 100%;
    height: 100%;
    border: none;
    display: block;
}
</style>
