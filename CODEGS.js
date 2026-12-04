// CONFIGURATION - UPDATED FOR AUTOXO
const SHEET_ID = "1geEj9BBkh3oSGxlB691hK1OIhU_ZPNJxB_OyaKmTQ0Q"; 
const DRIVE_FOLDER_ID = "1QZVLVvPs1BDJsEJzVTGTzSL0yTPQk0e4"; 
const SHEET_NAME = "carsale"; // Ensure your sheet tab is named 'carsale'

function doGet(e) {
  // Read operations don't need a lock to be faster
  try {
    if (["read", "readPage"].includes(e.parameter.action)) {
      return getSheetData(e.parameter);
    }
    return ContentService.createTextOutput("Autoxo Admin API is Online.");
  } catch (e) {
    return responseJSON({ status: "error", message: e.toString() });
  }
}

function doPost(e) {
  // Increased lock time to 30 seconds to handle image uploads
  const lock = LockService.getScriptLock();
  
  try {
    // Wait up to 30 seconds for other processes to finish
    lock.waitLock(30000); 
    
    const postData = JSON.parse(e.postData.contents);
    
    if (postData.action === "delete") {
      return deleteRow(postData.id);
    }
    
    if (postData.action === "create") {
      return createEntry(postData);
    }

    if (postData.action === "update") {
      return updateEntry(postData);
    }

    return responseJSON({ status: "error", message: "Invalid action" });
    
  } catch (error) {
    return responseJSON({ status: "error", message: "Server Error: " + error.toString() });
  } finally {
    lock.releaseLock();
  }
}

// --- HELPER FUNCTIONS ---

function getSheet() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.getSheets()[0];
  }
  return sheet;
}

function createEntry(data) {
  const sheet = getSheet();
  const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  
  // 1. Upload Images
  const imageUrls = uploadImages(data.images, folder);

  // 2. Prepare Row
  const id = new Date().getTime().toString(); 
  const date = new Date().toISOString().split('T')[0];

  const row = buildRowArray(data, imageUrls, id, date);
  sheet.appendRow(row);
  
  return responseJSON({ status: "success", message: "Vehicle created successfully!", id: id });
}

function updateEntry(data) {
  const sheet = getSheet();
  const idToUpdate = data.id;
  const rowIndex = findVehicleRow(sheet, idToUpdate);
  if (!rowIndex) return responseJSON({ status: "error", message: "ID not found for update" });
  const existingRowData = sheet.getRange(rowIndex, 1, 1, 37).getValues()[0];
  const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  
  // Logic: Only upload if new images are sent. Otherwise keep existing (cols 14-33)
  let imageUrls = [];
  if (data.images && data.images.length > 0) {
    imageUrls = uploadImages(data.images, folder);
  } else {
    // Preserve existing images
    imageUrls = existingRowData.slice(14, 34); 
    // Ensure array length is 20
    while(imageUrls.length < 20) imageUrls.push("");
  }

  const originalDate = existingRowData[35]; 
  const updatedRow = buildRowArray(data, imageUrls, idToUpdate, originalDate);

  sheet.getRange(rowIndex, 1, 1, updatedRow.length).setValues([updatedRow]);

  return responseJSON({ status: "success", message: "Vehicle updated successfully!" });
}

function findVehicleRow(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2 || !id) return null;
  const cell = sheet.getRange(2, 37, last - 1, 1)
    .createTextFinder(String(id)).matchEntireCell(true).findNext();
  return cell ? cell.getRow() : null;
}

function deleteRow(idToDelete) {
  const sheet = getSheet();
  const row = findVehicleRow(sheet, idToDelete);
  if (!row) return responseJSON({ status: "error", message: "ID not found" });
  sheet.deleteRow(row);
  return responseJSON({ status: "success", message: "Deleted successfully" });
}

function getSheetData(params) {
  const sheet = getSheet();
  const last = sheet.getLastRow();
  const size = Math.min(50, Math.max(1, parseInt(params.limit, 10) || 24));
  const pages = Math.max(1, Math.ceil((last - 1) / size));
  const page = Math.min(pages, Math.max(1, parseInt(params.page, 10) || 1));
  const end = last - (page - 1) * size;
  const count = Math.max(0, Math.min(size, end - 1));
  const rows = count ? sheet.getRange(end - count + 1, 1, count, 37).getValues() : [];

  const result = rows.map(r => {
    // Safety pad
    while(r.length <= 36) r.push("");

    return {
      brand: r[0], model: r[1], grade: r[2], type: r[3],
      year: r[4], mileage: r[5], fuel: r[6], transmission: r[7],
      color: r[8], engine: r[9], condition: r[10], price: r[11],
      location: r[12], description: r[13],
      images: r.slice(14, 34).filter(url => typeof url === 'string' && url.trim() !== ""), 
      image1: r[14], 
      availability: r[34], posted_date: r[35], id: r[36]
    };
  });
  
  result.reverse(); 
  return responseJSON({ status: "success", data: result.filter(car => car.id), page, pages });
}

// --- UTILS ---

function uploadImages(imageObjects, folder) {
  const urls = [];
  for (let i = 0; i < 20; i++) {
    if (imageObjects && imageObjects[i] && imageObjects[i].data) {
      try {
        const imgObj = imageObjects[i]; 
        
        // Robust Base64 extraction
        const parts = imgObj.data.split(',');
        const encodedImage = parts.length > 1 ? parts[1] : parts[0];
        
        const blob = Utilities.newBlob(Utilities.base64Decode(encodedImage), imgObj.mimeType, imgObj.name || ("image" + i + ".jpg"));
        const file = folder.createFile(blob);
        
        // BUG FIX: Extract and save the URL FIRST!
        // This ensures the link is saved to the sheet even if setSharing fails due to Workspace admin restrictions.
        const fileUrl = "https://drive.google.com/thumbnail?id=" + file.getId() + "&sz=w1000";
        urls.push(fileUrl);
        
        try {
          // Attempt to make public
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (shareErr) {
          console.log("Sharing error (URL safely saved anyway): " + shareErr);
        }
        
      } catch (e) {
        console.log("Error creating file: " + e);
        urls.push(""); // Push empty string to maintain 20 column alignment
      }
    } else {
      urls.push("");
    }
  }
  return urls;
}

function buildRowArray(data, imageUrls, id, date) {
  // Ensure exactly 20 image columns
  const safeImages = [];
  for(let i=0; i<20; i++) {
    safeImages.push(imageUrls[i] || "");
  }

  return [
    data.brand || "", data.model || "", data.grade || "", data.type || "",
    data.year || "", data.mileage || "", data.fuel || "", data.transmission || "",
    data.color || "", data.engine || "", data.condition || "", data.price || "",
    data.location || "", data.description || "",
    ...safeImages, 
    data.availability || "Available", date, id
  ];
}

function responseJSON(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}