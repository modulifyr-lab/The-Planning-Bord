{
  "DisabledResources": [],
  "Enabled": true,
  "RuntimeCaching": [
    {
      "UrlPattern": "^https://fonts\\.googleapis\\.com/.*",
      "Handler": "CacheFirst",
      "CacheStrategy": {
        "Type": "Performance",
        "Behavior": "CacheFirst"
      },
      "Expiration": {
        "Duration": 365,
        "UseVersionedUrl": true
      }
    },
    {
      "UrlPattern": "^https://fonts\\.gstatic\\.com/.*",
      "Handler": "CacheFirst",
      "CacheStrategy": {
        "Type": "Performance",
        "Behavior": "CacheFirst"
      },
      "Expiration": {
        "Duration": 365,
        "UseVersionedUrl": true
      }
    },
    {
      "UrlPattern": "\\.(png|jpg|jpeg|svg|gif|ico)$",
      "Handler": "CacheFirst",
      "CacheStrategy": {
        "Type": "Performance",
        "Behavior": "CacheFirst"
      },
      "Expiration": {
        "Duration": 30,
        "UseVersionedUrl": true
      }
    },
    {
      "UrlPattern": "\\.(css|js)$",
      "Handler": "CacheFirst",
      "CacheStrategy": {
        "Type": "Performance",
        "Behavior": "CacheFirst"
      },
      "Expiration": {
        "Duration": 1,
        "UseVersionedUrl": true
      }
    },
    {
      "UrlPattern": "/api/.*",
      "Handler": "NetworkFirst",
      "CacheStrategy": {
        "Type": "Api",
        "Behavior": "NetworkFirst"
      },
      "Expiration": {
        "Duration": 1,
        "UseVersionedUrl": true
      },
      "NetworkTimeoutSeconds": 30
    }
  ]
}
