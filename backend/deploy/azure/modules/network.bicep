// Private networking, used only when networkMode = 'private': a VNet with one subnet for the Container Apps environment and one,
// delegated, for PostgreSQL Flexible Server, plus the private DNS zone the database name resolves in.

param baseName string
param location string
param addressSpace string = '10.40.0.0/16'
@description('Subnet of the Container Apps environment. A consumption-only environment needs at least /23.')
param appsSubnetPrefix string = '10.40.0.0/23'
@description('Delegated subnet of PostgreSQL Flexible Server (/28 or larger).')
param dbSubnetPrefix string = '10.40.2.0/28'
param tags object = {}

resource vnet 'Microsoft.Network/virtualNetworks@2023-11-01' = {
  name: '${baseName}-vnet'
  location: location
  tags: tags
  properties: {
    addressSpace: { addressPrefixes: [addressSpace] }
    subnets: [
      {
        name: 'apps'
        properties: {
          addressPrefix: appsSubnetPrefix
          delegations: [
            { name: 'containerapps', properties: { serviceName: 'Microsoft.App/environments' } }
          ]
        }
      }
      {
        name: 'db'
        properties: {
          addressPrefix: dbSubnetPrefix
          delegations: [
            { name: 'postgres', properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' } }
          ]
        }
      }
    ]
  }
}

// The zone name must end in .postgres.database.azure.com (Flexible Server private access).
resource dnsZone 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: '${baseName}.private.postgres.database.azure.com'
  location: 'global'
  tags: tags
}

resource dnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: dnsZone
  name: '${baseName}-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: vnet.id }
  }
}

output appsSubnetId string = '${vnet.id}/subnets/apps'
output dbSubnetId string = '${vnet.id}/subnets/db'
output dnsZoneId string = dnsZone.id
