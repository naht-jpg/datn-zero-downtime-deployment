```mermaid
erDiagram

  "Article" {
    Int id "🗝️"
    String slug 
    String title 
    String description 
    String body 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "Comment" {
    Int id "🗝️"
    DateTime createdAt 
    DateTime updatedAt 
    String body 
    }
  

  "Tag" {
    Int id "🗝️"
    String name 
    }
  

  "User" {
    Int id "🗝️"
    String email 
    String username 
    String password 
    String image "❓"
    String bio "❓"
    Boolean demo 
    }
  
    "Article" o{--}o "Tag" : "tagList"
    "Article" o|--|| "User" : "author"
    "Article" o{--}o "User" : "favoritedBy"
    "Article" o{--}o "Comment" : "comments"
    "Comment" o|--|| "Article" : "article"
    "Comment" o|--|| "User" : "author"
    "Tag" o{--}o "Article" : "articles"
    "User" o{--}o "Article" : "articles"
    "User" o{--}o "Article" : "favorites"
    "User" o{--}o "User" : "followedBy"
    "User" o{--}o "User" : "following"
    "User" o{--}o "Comment" : "comments"
```
