<?php
/**
 * DastyabPlus Reusable Chatbot Component Include
 * Usage: <?php include __DIR__ . '/includes/chatbot.php'; ?>
 * (Or load via <link rel="stylesheet" href="css/chatbot.css"> and <script src="js/app/chatbot.js"></script>)
 */
$prefix = defined('DP_ASSET_PREFIX') ? DP_ASSET_PREFIX : '';
?>
<!-- DastyabPlus Floating FAQ Chatbot Assets -->
<link rel="stylesheet" href="<?= htmlspecialchars($prefix) ?>css/chatbot.css">
<script src="<?= htmlspecialchars($prefix) ?>js/app/chatbot.js" defer></script>
