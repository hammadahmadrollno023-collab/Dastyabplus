FROM php:8.2-apache
RUN apt-get update && apt-get install -y libpng-dev libsqlite3-dev libjpeg-dev libwebp-dev libpq-dev && docker-php-ext-configure gd --with-jpeg --with-webp && docker-php-ext-install pdo pdo_pgsql pdo_sqlite gd && a2enmod rewrite headers
COPY . /var/www/html/
RUN mkdir -p /var/www/html/uploads /var/www/html/api/storage && chown -R www-data:www-data /var/www/html/uploads /var/www/html/api/storage || true
CMD sh -c "sed -i 's/Listen 80/Listen ${PORT:-10000}/' /etc/apache2/ports.conf && sed -i 's/:80/:${PORT:-10000}/' /etc/apache2/sites-available/000-default.conf && apache2-foreground"
