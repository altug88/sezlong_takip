# Sezlong Takip Kurulum

## Yeni Bilgisayara Tasima

1. Bu klasoru yeni bilgisayara kopyalayin.
2. Yeni bilgisayarda Python 3 kurulu degilse kurun: https://www.python.org/downloads/
3. Klasorun icindeki `start-sezlong-server.cmd` dosyasina cift tiklayin.
4. Admin bilgisayarda uygulamayi acmak icin:
   `http://127.0.0.1:8000/`
5. Telefon veya tabletler icin ayni Wi-Fi aginda admin bilgisayarin IP adresini kullanin:
   `http://ADMIN_BILGISAYAR_IP:8000/`

## Windows Acilisinda Otomatik Baslatma

`install-startup.cmd` dosyasina cift tiklayin.

Bu islem Windows Startup klasorune kisayol ekler. Bilgisayar acilip kullanici oturumu acildiginda sunucu otomatik baslar.

## Kullanici Bilgileri

Admin:
- Kullanici adi: `admin`
- Sifre: `1234`

Bosaltma kullanicisi:
- Kullanici adi: `user`
- Sifre: `1892`

## Veri Dosyasi

Tum ortak veriler `data.json` dosyasinda tutulur.

Yeni gune gecildiginde sistem otomatik olarak sezlonglari bos baslatir.

## Durdurma

Sunucuyu kapatmak icin `stop-server.cmd` dosyasina cift tiklayin.

## Notlar

- Telefon/tabletlerden erisim icin Windows Guvenlik Duvari port `8000` icin izin isteyebilir.
- Telefonlarda `127.0.0.1` kullanmayin. Bu adres telefonun kendisini gosterir.
- Telefon/tablet icin admin bilgisayarin yerel IP adresi gerekir.
