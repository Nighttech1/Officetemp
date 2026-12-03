# OfficeTemp на VPS

Рабочий адрес — https://office.estateinsight.ru. Nginx на VPS принимает HTTPS и передаёт запросы в Next.js на 127.0.0.1:92. Next.js проксирует /api/v1 и /health в FastAPI. PostgreSQL, Redis и Celery работают во внутренней сети Docker Compose. Основной домен estateinsight.ru обслуживает FinGrad.

## Первый запуск

1. В DNS зоны estateinsight.ru создайте запись A с именем office и публичным IPv4 VPS. Для выпуска сертификата Let's Encrypt поддомен должен открываться на этом VPS по TCP 80, для сайта — по TCP 443. Наружу порт 92 открывать не требуется.
2. Для Ubuntu нужны работающий системный Nginx с подключённым /etc/nginx/conf.d/*.conf, Certbot, Docker Engine с Compose v2 (поддержка up --wait), openssl, curl, gzip и python3. У пользователя деплоя должен быть доступ к Docker и к настройке Nginx от root через sudo -n или прямой вход root. Команда обновления сертификатов — certbot renew, обычно её запускает таймер Certbot.
3. Для Actions создайте отдельную пару ключей командой `ssh-keygen -t ed25519 -f officetemp-deploy -N ''` на доверенном компьютере. Добавьте строку из officetemp-deploy.pub в ~/.ssh/authorized_keys пользователя деплоя. Права на каталог .ssh — 700, на authorized_keys — 600.
4. В Settings → Secrets and variables → Actions → Repository secrets добавьте четыре значения.

| Имя | Значение |
|---|---|
| VPS_HOST | Публичный IP или SSH-имя VPS |
| VPS_USER | Пользователь SSH, которому выдали ключ |
| VPS_SSH_KEY | Весь файл officetemp-deploy с начальной и конечной строками закрытого ключа OpenSSH |
| VPS_KNOWN_HOSTS | Строка публичного ключа **сервера**, полученная в доверенной консоли VPS командой ниже |

```sh
awk '{print "officetemp-vps", $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
```

5. SSH по умолчанию использует порт 22. Для другого порта задайте repository **variable** VPS_PORT.
6. Откройте Actions → Deploy OfficeTemp → Run workflow → main. Следующие изменения приложения или конфигурации деплоя в main запускают обновление автоматически. Успешный workflow проверяет /login и JSON-ответ /health по публичному HTTPS.

## Данные и почта

При первом запуске скрипт генерирует пароль PostgreSQL и ключ JWT в ~/officetemp/production.env с правами 600. Сохраните резервную копию файла и включите штатные резервные копии томов officetemp_pgdata и officetemp_runtime. База, очередь и файлы находятся в постоянных именованных томах. Перед миграциями скрипт сохраняет последний дамп в ~/officetemp/pre-migration.sql.gz.

Для писем восстановления пароля укажите SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, SMTP_TO и SMTP_USE_TLS в production.env на сервере, затем повторите workflow. До подключения SMTP контактная форма сохраняет обращения на диске.

Компании регистрируются на /register. У каждой организации своя библиотека подписей. Прежние общие записи остаются в исходных таблицах. Для передачи таких записей компании нужно отдельно установить владельца.
