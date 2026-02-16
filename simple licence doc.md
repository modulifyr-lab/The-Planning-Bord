Developer Documentation
Complete guide to integrating Simple License API into your applications. Validate licenses, manage activations, and protect your software.

Welcome back, rijan.d.devil@gmail.com! The examples below use your real license keys for easy testing.

Getting Started
The Simple License API provides public endpoints for license activation and validation in your client software. All API requests are made over HTTPS and use JSON for request and response bodies.

Base URL
https://simplelicense.app/api/public/
Rate Limiting
API requests are rate limited to ensure fair usage:

Activation: 30 requests per hour per license key, 100 per hour per IP
Validation: 200 requests per hour per license key, 1000 per hour per IP
Rate limit headers are included in all responses
Exceeded limits return HTTP 429 status
Authentication
The public API endpoints for license activation and validation do not require authentication. Instead, they use the license key and machine ID combination for validation and security.

No API Keys Required
Client software does not need to embed API keys, eliminating security risks from reverse engineering.

Request Format
All requests require only:

license_key - The license key to activate/validate
machine_id - Unique identifier for the machine
License Activation
Activate a license key on a specific machine. This creates an activation record and decrements the available activation count. Only call this when installing your software for the first time.

POST /api/public/activate/
Public
Request Parameters
Parameter	Type	Required	Description
license_key	string	Yes	The license key to activate
machine_id	string	Yes	Unique identifier for the machine
Example Request
curl -X POST https://simplelicense.app/api/public/activate/ \
  -H "Content-Type: application/json" \
  -d '{
    "license_key": "YOUR_LICENSE_KEY_HERE",
    "machine_id": "550e8400-e29b-41d4-a716-446655440000"
  }'
Response Example
{
  "success": true,
  "message": "License activated successfully",
  "activation_id": "act_1234567890",
  "license_data": {
    "license_key": "YOUR_LICENSE_KEY_HERE",
    "machine_id": "550e8400-e29b-41d4-a716-446655440000",
    "status": "Active",
    "activated_at": "2024-01-15T10:35:00Z",
    "expires_at": "2024-12-31T23:59:59Z",
    "activation_limit": 5,
    "activations_remaining": 4,
    "product_name": "My Software Pro"
  }
}
License Validation
Validate a license key to check if it's active and can be used. This endpoint should be called when your application starts or periodically during runtime.

POST /api/public/validate/
Public
Request Parameters
Parameter	Type	Required	Description
license_key	string	Yes	The license key to validate
machine_id	string	Yes	Unique identifier for the machine
cURL
Python
JavaScript
C#
using System;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

public class LicenseValidator
{
    private readonly HttpClient _httpClient;
    
    public LicenseValidator()
    {
        _httpClient = new HttpClient();
    }
    
    public async Task<bool> ValidateLicenseAsync(string licenseKey, string machineId)
    {
        try
        {
            var requestData = new
            {
                license_key = licenseKey,
                machine_id = machineId
            };
            
            var json = JsonSerializer.Serialize(requestData);
            var content = new StringContent(json, Encoding.UTF8, "application/json");
            
            var response = await _httpClient.PostAsync(
                "https://simplelicense.app/api/public/validate/", 
                content
            );
            
            var responseJson = await response.Content.ReadAsStringAsync();
            var result = JsonSerializer.Deserialize<ValidationResponse>(responseJson);
            
            if (result.Valid)
            {
                Console.WriteLine($"License is valid! Status: {result.Status}");
                Console.WriteLine($"Activations remaining: {result.LicenseData.ActivationsRemaining}");
                return true;
            }
            else
            {
                Console.WriteLine($"License validation failed: {result.Error}");
                return false;
            }
        }
        catch (Exception ex)
        {
            Console.WriteLine($"API request failed: {ex.Message}");
            return false;
        }
    }
}

// Usage
var validator = new LicenseValidator();
await validator.ValidateLicenseAsync("YOUR_LICENSE_KEY_HERE", "550e8400-e29b-41d4-a716-446655440000");
Response Example
{
  "valid": true,
  "status": "Active",
  "message": "License is valid",
  "license_data": {
    "license_key": "YOUR_LICENSE_KEY_HERE",
    "machine_id": "550e8400-e29b-41d4-a716-446655440000",
    "status": "Active",
    "validated_at": "2024-01-15T11:00:00Z",
    "expires_at": "2024-12-31T23:59:59Z",
    "activation_limit": 5,
    "activations_remaining": 4,
    "product_name": "My Software Pro",
    "activated_at": "2024-01-15T10:35:00Z"
  }
}
Error Handling
All error responses use a standardized format for easy parsing. The API provides both human-readable error messages and programmatic error codes for proper error handling.

HTTP Status Codes
Status Code	Meaning	When Used	Action
200	Success	Successful validation	Process response data
201	Created	Successful activation	License activated successfully
400	Bad Request	All validation and license errors	Check error code and message
429	Rate Limited	Too many requests	Wait for retry_after seconds
500	Server Error	Internal server issues	Retry with exponential backoff
Error Response Format
All error responses use a simple, consistent format:

{
  "valid": false,
  "error": "No active activation found for this machine.",
  "error_code": "NO_ACTIVE_ACTIVATION"
}
For activation endpoints, the format is similar but uses success instead of valid:

{
  "success": false,
  "error": "License key has reached its activation limit.",
  "error_code": "ACTIVATION_LIMIT_REACHED"
}
HTTP Status Codes: All license and validation errors return HTTP 400. Only rate limiting returns HTTP 429.

Error Codes Reference
Use these error codes for programmatic error handling:

License Key Errors (HTTP 400)
Error Code	HTTP Status	Description	Resolution
MISSING_LICENSE_KEY	400	License key parameter not provided	Include license_key in request
INVALID_LICENSE_KEY	400	License key doesn't exist	Verify license key is correct
LICENSE_EXPIRED	400	License key has expired	Customer needs to renew license
LICENSE_REVOKED	400	License key has been revoked	License cannot be used
ACCOUNT_SUSPENDED	400	License owner's account is suspended	Account needs to be reactivated
Activation Errors (HTTP 400)
Error Code	HTTP Status	Description	Resolution
ACTIVATION_LIMIT_REACHED	400	No more activations available	Customer needs additional licenses
NO_ACTIVE_ACTIVATION	400	No activation found for this machine	License needs to be activated first
REACTIVATION_NOT_ALLOWED	400	Cannot reactivate revoked license	License status must be Active
INVALID_MACHINE_ID	400	Machine ID is empty or invalid	Provide valid machine identifier
System Errors
Error Code	HTTP Status	Description	Resolution
RATE_LIMIT_EXCEEDED	429	Too many requests in time window	Wait for retry_after seconds
VALIDATION_ERROR	400	Generic validation failure	Check error message for details
Error Handling Examples
Python
JavaScript
C#
public static string HandleApiError(dynamic responseData)
{
    string errorCode = responseData?.error_code;
    string errorMessage = responseData?.error;
    
    return errorCode switch
    {
        "INVALID_LICENSE_KEY" => "Please check your license key and try again.",
        "LICENSE_EXPIRED" => "Your license has expired. Please renew to continue.",
        "ACTIVATION_LIMIT_REACHED" => "Maximum activations reached. Contact support for more licenses.",
        "NO_ACTIVE_ACTIVATION" => "License needs to be activated on this machine first.",
        "RATE_LIMIT_EXCEEDED" => "Too many requests. Please wait before trying again.",
        _ => $"License error: {errorMessage}"
    };
}

// Example usage
public async Task<bool> ValidateLicenseAsync(string licenseKey, string machineId)
{
    try
    {
        var result = await CallApiAsync(licenseKey, machineId);
        
        if (!result.Valid)
        {
            string userMessage = HandleApiError(result);
            MessageBox.Show(userMessage, "License Error");
            return false;
        }
        
        return true;
    }
    catch (Exception ex)
    {
        MessageBox.Show("Network error. Please check your connection.", "Error");
        return false;
    }
}