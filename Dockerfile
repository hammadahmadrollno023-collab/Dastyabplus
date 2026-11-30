FROM php:8.2-apache
RUN apt-get update && apt-get install -y libpq-dev libsqlite3-dev libjpeg-dev libpng-dev libwebp-dev \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install pdo pdo_pgsql pdo_sqlite gd \
    && a2enmod rewrite headers
COPY . /var/www/html/
RUN chown -R www-data:www-data /var/www/html/uploads /var/www/html/api/storage
EXPOSE 80